import * as FileSystem from 'expo-file-system/legacy';
import { router, useFocusEffect } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ArchiveTile } from '@/components/archive-tile';
import { CreateFab, FAB_SPACE } from '@/components/create-fab';
import { HealthConsentSheet } from '@/components/health-consent-sheet';
import { HomeEmpty } from '@/components/home-empty';
import { RecapBanner } from '@/components/recap-banner';
import { ThumbStack } from '@/components/runaries-art';
import { SelectBar } from '@/components/select-bar';
import { SoftButton } from '@/components/soft-button';
import { TabTitle } from '@/components/tab-title';
import { Colors, FontSize, Fonts, Radius } from '@/constants/theme';
import { accountEnabled } from '@/lib/account';
import { answerHealthConsent, useBackupState } from '@/lib/backup';
import { getDraft, type Draft } from '@/lib/draft-store';
import { deleteState, onDeleteState, requestDelete } from '@/lib/pending-delete';
import { getPendingInvite } from '@/lib/pending-invite';
import { listResults, sameResults, type SavedResult } from '@/lib/results-store';
import { boardName, dayText, keyOf, leftText, monthRows, nextTurn, runDay, videoItems, type ArchiveItem } from '@/lib/runaries';
import { goUpload, withLogin } from '@/lib/runaries-navigation';
import { isSampleRun } from '@/lib/sample-run';
import { useCreationFlow } from '@/state/creation-flow';
import { TAB_BAR_HEIGHT, useHomeTabs } from '@/state/home-tabs';
import { useBoards } from '@/state/my-boards';

// FRD: home-and-library §1-1 화면 구성
// 위에서부터 리캡 배너 → 이어서 만들기 → 내 차례인 러너리즈 하나 → 내 영상의 달별 목록이다.

const PAD = 16;
const GAP = 12;
const NONE: ReadonlySet<string> = new Set();

export default function HomeScreen() {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const tileWidth = Math.max(1, Math.floor((width - PAD * 2 - GAP) / 2));
  const { setSelecting } = useHomeTabs();
  const { ongoing, token, today } = useBoards();
  const { loadDraft } = useCreationFlow();
  /** 아직 읽지 않았으면 null. 읽기 전에는 비었다고 하지 않는다 */
  const [results, setResults] = useState<SavedResult[] | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  /** 고르는 중이면 고른 것들. 아니면 null */
  const [selected, setSelected] = useState<ReadonlySet<string> | null>(null);
  const { gone } = useSyncExternalStore(onDeleteState, deleteState);

  useFocusEffect(useCallback(() => {
    let alive = true;
    // 그대로면 바꾸지 않는다. 바꾸면 탭을 오갈 때마다 그림을 모두 다시 그려 화면이 늦게 바뀐다
    listResults().then(value => { if (alive) setResults((now) => (now && sameResults(now, value) ? now : value)); });
    getDraft().then(value => { if (alive) setDraft(value); });
    // 고르다가 다른 화면으로 가면 고르기를 끝낸다. 숨긴 하단 탭도 돌아온다
    return () => { alive = false; setSelected(null); };
  }, []));
  const selecting = selected !== null;
  useEffect(() => { setSelecting(selecting); }, [selecting, setSelecting]);

  // 로그인하기 전에 누른 초대가 있으면 이어서 연다(합동 그리기 FRD §3). 초대 화면이 기억을 지우고 바로 함께하게 한다
  useFocusEffect(useCallback(() => {
    if (!token) return;
    let alive = true;
    getPendingInvite().then((invite) => { if (alive && invite) router.push(`/drawing/invite/${invite.id}`); });
    return () => { alive = false; };
  }, [token]));
  // 로그인 FRD §5-0: 올릴 러닝 기록이 있으면 저장해도 되는지 한 번 묻는다. 초대를 받고 온 길이면 초대가 먼저다
  // 답하지 않고 닫으면 다음에 앱을 열 때 다시 묻는다
  const { needsConsent } = useBackupState();
  const [consent, setConsent] = useState<'wait' | 'ask' | 'later'>('wait');
  useFocusEffect(useCallback(() => {
    if (!token || !needsConsent) return;
    let alive = true;
    getPendingInvite().then((invite) => { if (alive && !invite) setConsent((now) => (now === 'wait' ? 'ask' : now)); });
    return () => { alive = false; };
  }, [token, needsConsent]));

  const items = videoItems((results ?? []).filter((r) => !gone.has(`video:${r.id}`)));
  const empty = results !== null && items.length === 0;
  const rows: Row[] = [...monthRows(items), ...(items.length > 0 ? [{ type: 'end' } as const] : [])];
  const turn = nextTurn(ongoing, today);

  const openItem = (item: ArchiveItem) => {
    if (selected) {
      const next = new Set(selected);
      if (!next.delete(keyOf(item))) next.add(keyOf(item));
      setSelected(next);
    } else router.push(`/result/${item.id}`);
  };
  const removeSelected = () => {
    const targets = items.filter((x) => selected?.has(keyOf(x)));
    setSelected(null);
    requestDelete(targets.map(({ kind, id }) => ({ kind, id })));
  };

  const handleResumeDraft = async () => {
    if (!draft) return;
    const { run, backgroundImagePath, backgroundPhoto, lastEditedAt: _, ...edits } = draft;
    // 초안의 배경은 앱 업데이트나 재설치 사이에 깨질 수 있는 경로다. 편집을 다 끝낸 뒤에 실패로 알기보다
    // 시작 전에 확인해서 배경만 다시 고르게 한다(docs/product/features/background-selection.md)
    const bgInfo = await FileSystem.getInfoAsync(backgroundImagePath);
    if (!bgInfo.exists) {
      Alert.alert('배경 이미지를 다시 골라야 해요', '이전에 쓴 배경 사진을 더 이상 찾을 수 없어요. 배경만 다시 골라 주세요. 나머지 편집 내용은 그대로 유지돼요.', [
        {
          text: '확인',
          onPress: () => {
            loadDraft({ ...edits, selectedRun: run, backgroundImagePath: null, backgroundPhoto: undefined });
            router.push('/background-selection');
          },
        },
      ]);
      return;
    }
    loadDraft({ ...edits, selectedRun: run, backgroundImagePath, backgroundPhoto });
    router.push('/edit');
  };

  const renderRow = ({ item: row, index }: { item: Row; index: number }) => {
    switch (row.type) {
      case 'month':
        return (
          <View style={styles.month}>
            <Text style={styles.monthText} accessibilityRole="header" accessibilityLabel={`${row.title}, ${row.count}개`}>
              {row.title}<Text style={styles.monthCount}>  {row.count}개</Text>
            </Text>
            {index === 0 && !selecting && (
              <Pressable onPress={() => setSelected(NONE)} accessibilityRole="button" style={styles.select}>
                <Text style={styles.selectText}>선택</Text>
              </Pressable>
            )}
          </View>
        );
      case 'pair':
        return (
          <View style={styles.pair}>
            {row.items.map((item) => (
              <ArchiveTile key={keyOf(item)} item={item} width={tileWidth} token={null} today={today}
                picked={selected ? selected.has(keyOf(item)) : null} fresh={false} onPress={openItem} />
            ))}
          </View>
        );
      case 'end':
        return <Text style={styles.end}>여기가 첫 기록이에요</Text>;
    }
  };

  return (
    <View style={styles.screen}>
      {/* SafeAreaView는 한 박자 늦게 여백을 잡아 제목이 상태 표시줄과 겹쳐 보인다 */}
      <View style={[styles.screen, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]}>
        <FlatList
          data={rows}
          keyExtractor={(row) => ('key' in row ? `${row.type}:${row.key}` : row.type)}
          renderItem={renderRow}
          contentContainerStyle={[styles.list, { paddingBottom: empty ? 24 : FAB_SPACE }]}
          showsVerticalScrollIndicator={false}
          initialNumToRender={6} windowSize={7}
          ListHeaderComponent={
            <View style={styles.header}>
              <TabTitle title="Runary" />
              {/* 리캡 PRD: 로그인이 필수라 서버가 있는 빌드에서만 보인다 */}
              {accountEnabled && <RecapBanner onPress={() => withLogin(() => router.push('/recap'))} />}
              {draft && (
                <Pressable onPress={() => { void handleResumeDraft(); }} accessibilityRole="button" style={({ pressed }) => [styles.draft, pressed && styles.pressed]}>
                  <View style={styles.texts}>
                    <Text style={styles.name}>이어서 만들기</Text>
                    <Text style={styles.note}>
                      {isSampleRun(draft.run) ? '샘플 기록 · ' : ''}{(draft.run.distanceMeters / 1000).toFixed(2)}km · {dayText(runDay(draft.run.date))}
                    </Text>
                  </View>
                  <SymbolView name="chevron.right" size={16} weight="semibold" tintColor={Colors.textMuted} />
                </Pressable>
              )}
              {turn && (
                <View style={styles.turn}>
                  <Pressable onPress={() => router.push(`/drawing/${turn.id}`)} accessibilityRole="button" style={({ pressed }) => [styles.turnMain, pressed && styles.pressed]}>
                    <ThumbStack thumbs={turn.thumbs} width={46} height={62} radius={10} token={token ?? null} />
                    <View style={styles.texts}>
                      <Text numberOfLines={1} style={styles.name}>{boardName(turn, today)}</Text>
                      <Text numberOfLines={1} style={styles.note}>내 차례 · {leftText(turn.endDate, today)}</Text>
                    </View>
                  </Pressable>
                  <SoftButton title="올리기" label={`${boardName(turn, today)}에 내 러닝 올리기`} onPress={() => goUpload(turn.id)} />
                </View>
              )}
              {empty && (
                <HomeEmpty onPress={() => router.push('/record-selection')}
                  minHeight={accountEnabled || draft || turn ? 0 : height - insets.top - insets.bottom - TAB_BAR_HEIGHT - 90} />
              )}
            </View>
          }
        />
        {results !== null && !empty && !selecting && <CreateFab />}
      </View>

      {selected && <SelectBar count={selected.size} onDelete={removeSelected} onCancel={() => setSelected(null)} />}
      <HealthConsentSheet visible={needsConsent && consent === 'ask'} onAnswer={answerHealthConsent} onClose={() => setConsent('later')} />
    </View>
  );
}

type Row = ReturnType<typeof monthRows>[number] | { type: 'end' };

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  list: { paddingHorizontal: PAD },
  header: { gap: 12 },
  pressed: { opacity: 0.7 },
  texts: { flex: 1, gap: 2 },
  name: { fontFamily: Fonts.sansBold, fontSize: FontSize.name, lineHeight: 24, color: Colors.text },
  note: { fontFamily: Fonts.sans, fontSize: FontSize.note, lineHeight: 20, color: Colors.textMuted },
  draft: {
    minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 20, paddingHorizontal: 18, paddingVertical: 10,
    backgroundColor: Colors.bgCard, borderWidth: 1, borderColor: Colors.border,
  },
  turn: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: Radius.card, padding: 14, backgroundColor: Colors.bgCard },
  turnMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 14 },
  month: { minHeight: 48, marginTop: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  monthText: { flexShrink: 1, fontFamily: Fonts.sansBold, fontSize: FontSize.group, color: Colors.text },
  monthCount: { fontFamily: Fonts.sans, fontSize: FontSize.body, color: Colors.textMuted },
  select: { height: 48, justifyContent: 'center', paddingLeft: 16 },
  selectText: { fontFamily: Fonts.sans, fontSize: FontSize.body, color: Colors.textMuted },
  pair: { flexDirection: 'row', gap: GAP, paddingBottom: 18 },
  end: { paddingVertical: 18, fontFamily: Fonts.sans, fontSize: FontSize.note, color: Colors.textMuted, textAlign: 'center' },
});
