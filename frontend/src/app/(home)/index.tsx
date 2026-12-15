import { router, useFocusEffect } from 'expo-router';
import * as FileSystem from 'expo-file-system/legacy';
import { SymbolView } from 'expo-symbols';
import { useCallback, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { StartupLoading } from '@/components/startup-loading';
import { RouteThumbnail } from '@/components/route-thumbnail';
import { DrawingEntry } from '@/components/drawing-entry';
import { AppPermissionsLink } from '@/components/internal-run-entry';
import { PrivacyPolicyLink } from '@/components/privacy-policy-link';
import { ThemedButton } from '@/components/ui';
import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import { hasConnectedOnce, markConnectedOnce } from '@/lib/connection-store';
import { getDraft, type Draft } from '@/lib/draft-store';
import { listResults, type SavedResult } from '@/lib/results-store';
import { isSampleRun } from '@/lib/sample-run';
import { useCreationFlow } from '@/state/creation-flow';
import { accountEnabled, checkSession, isLoggedIn } from '@/lib/account';
import { startBackup } from '@/lib/backup';
import { trackingEnabled } from '../../../modules/run-tracking/src/RunTracking';

// 홈과 보관함 FRD §1: 홈은 결과물 목록이다.
// §1-1 화면 구성(위→아래): 이어서 만들기(§3, 있을 때만) → 새로 만들기(항상) →
// 결과물 목록(있으면) → 쇼케이스(§4, 여유 시라 v0는 생략)
//
// 디자인: "3안" 시안 S1 — "메추리 / ARCHIVE · N" 헤더 + 최근 결과물 큰 카드(하단
// 메타정보 + ▶) + 결과물 2열 그리드. 측정 버전의 진입은 하단 탭 FRD를 따른다.

export default function HomeScreen() {
  const { width } = useWindowDimensions();
  const heroSize = Math.max(1, width - 48);
  const gridSize = Math.max(1, (heroSize - Spacing.sm) / 2);
  const [results, setResults] = useState<SavedResult[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [checkedConnection, setCheckedConnection] = useState(false);
  const { loadDraft } = useCreationFlow();

  // connect.tsx(시안 S0): 앱을 한 번도 연결 안 해본 첫 실행에서만 보여준다.
  // 탭이 배경에서 마운트돼도 안내 화면으로 이동시키지 않는다.
  // 최초 확인 뒤에는 탭을 왕복해도 다시 검사하지 않는다.
  useFocusEffect(useCallback(() => {
    if (checkedConnection) return;
    let cancelled = false;
    (async () => {
      let connected = await hasConnectedOnce();
      if (cancelled) return;
      if (!connected) {
        // 이 플래그가 생기기 전부터 이미 쓰던 사람(만든 결과물이 있음)에게는
        // 이제 와서 첫 실행 화면을 보여주지 않는다 — 조용히 "연결됨"으로 채운다.
        const existing = await listResults();
        if (cancelled) return;
        if (existing.length === 0) { router.replace('/connect'); return; }
        await markConnectedOnce();
        connected = true;
      }
      // 로그인 FRD §2 로그인 입구: 로그인은 필수다. 첫 실행 안내를 지난 뒤, 로그인하지 않았으면 로그인 수단 선택으로 보낸다.
      // 서버 주소가 없는 빌드(서버 배포 전 스토어 빌드)에서는 관문이 없다
      const ok = await checkSession().catch(() => false);
      if (cancelled) return;
      if (!ok) { router.replace('/account/login'); return; }
      void startBackup();
      setCheckedConnection(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [checkedConnection]));

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      listResults().then(value => { if (alive) setResults(value); });
      getDraft().then(value => { if (alive) setDraft(value); });
      return () => { alive = false; };
    }, [])
  );

  const handleResumeDraft = async () => {
    if (!draft) return;
    // 실기기 피드백(2026-09-03): "다시 편집"과 같은 문제(docs/product/features/
    // background-selection.md 참고)가 "이어서 만들기"에도 그대로 있었다 — 초안의
    // backgroundImagePath도 앱 업데이트/재설치 사이에 깨질 수 있는 절대경로다.
    // 편집을 다 끝낸 뒤(공유 화면)에야 실패로 알기보다, 시작 전에 확인해서
    // 배경만 다시 고르게 안내한다.
    const bgInfo = await FileSystem.getInfoAsync(draft.backgroundImagePath);
    if (!bgInfo.exists) {
      Alert.alert('배경 이미지를 다시 골라야 해요', '이전에 쓴 배경 사진을 더 이상 찾을 수 없어요. 배경만 다시 골라주세요 — 나머지 편집 내용은 그대로 유지됩니다.', [
        {
          text: '확인',
          onPress: () => {
            loadDraft({
              backgroundImagePath: null,
              backgroundPhoto: undefined,
              selectedRun: draft.run,
              track: draft.track,
              preset: draft.preset,
              routeStyle: draft.routeStyle,
              handDrawing: draft.handDrawing,
              transform: draft.transform,
              smoothOptions: draft.smoothOptions,
              stampConfig: draft.stampConfig,
            });
            router.push('/background-selection');
          },
        },
      ]);
      return;
    }
    loadDraft({
      selectedRun: draft.run,
      track: draft.track,
      backgroundImagePath: draft.backgroundImagePath,
      backgroundPhoto: draft.backgroundPhoto,
      preset: draft.preset,
      routeStyle: draft.routeStyle,
      handDrawing: draft.handDrawing,
      transform: draft.transform,
      smoothOptions: draft.smoothOptions,
      stampConfig: draft.stampConfig,
    });
    router.push('/edit');
  };

  // 연결 여부를 확인하는 동안(또는 /connect로 리다이렉트하는 동안)은 홈 내용이
  // 잠깐 비쳤다 사라지는 걸 막는다.
  if (!checkedConnection) {
    return <StartupLoading />;
  }

  const [hero, ...rest] = results;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <FlatList
        data={rest}
        keyExtractor={(item) => item.id}
        numColumns={2}
        columnWrapperStyle={rest.length > 0 ? styles.row : undefined}
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
        ListFooterComponent={<View><AppPermissionsLink /><PrivacyPolicyLink /></View>}
        ListHeaderComponent={
          <View style={styles.headerBlock}>
            <View style={[styles.titleRow, accountEnabled && styles.titleRowCenter]}>
              <Text style={styles.title}>Runary</Text>
              {/* 로그인 FRD §2-1 내 계정 화면. 아이콘만 둔다. 서버 주소가 있는 빌드에서만 ARCHIVE 라벨 자리를 대신한다 */}
              {accountEnabled ? (
                // "나중에 하기"로 넘어온 실행이면 로그인부터 한다
                <Pressable onPress={() => router.push(isLoggedIn() ? '/account' : '/account/login')}
                  accessibilityRole="button" accessibilityLabel="내 계정"
                  style={({ pressed }) => [styles.accountButton, pressed && { opacity: 0.6 }]}>
                  <SymbolView name="person" size={22} tintColor={Colors.text} />
                </Pressable>
              ) : (
                <Text style={styles.archiveCount}>ARCHIVE · {results.length}</Text>
              )}
            </View>

            <DrawingEntry />

            {draft && (
              <Pressable onPress={handleResumeDraft} style={styles.draftBar}>
                <View>
                  <Text style={styles.draftLabel}>이어서 만들기</Text>
                  <Text style={styles.draftMeta}>
                    {isSampleRun(draft.run) ? '샘플 기록 · ' : ''}{(draft.run.distanceMeters / 1000).toFixed(2)}km · {draft.run.date.slice(0, 10)}
                  </Text>
                </View>
                <Text style={styles.draftChevron}>→</Text>
              </Pressable>
            )}

            {hero ? (
              <Pressable style={styles.heroCard} onPress={() => router.push(`/result/${hero.id}`)}>
                <RouteThumbnail
                  points={hero.track.coordinates}
                  preset={hero.preset}
                  routeStyle={hero.routeStyle} handDrawing={hero.handDrawing}
                  transform={hero.transform}
                  smoothOptions={hero.smoothOptions}
                  size={heroSize}
                  run={hero.run}
                  stampConfig={hero.stampConfig}
                  backgroundImagePath={hero.backgroundImagePath}
                  framing="content"
                />
                <View style={styles.heroMeta}>
                  <View>
                    <Text style={styles.heroDistance}>
                      {(hero.distanceMeters / 1000).toFixed(2)}
                      <Text style={styles.heroUnit}> km</Text>
                    </Text>
                    <Text style={styles.heroDate}>{isSampleRun(hero.run) ? '샘플 기록 · ' : ''}{hero.runDate.slice(0, 10)}</Text>
                  </View>
                  <View style={styles.playButton}>
                    <Text style={styles.playIcon}>▶</Text>
                  </View>
                </View>
              </Pressable>
            ) : (
              <View style={styles.emptyBox}>
                <Text style={styles.emptyTitle}>아직 만든 결과물이 없어요</Text>
                <Text style={styles.emptySub}>러닝 기록을 가져오거나 샘플로 먼저 만들어 보세요.</Text>
              </View>
            )}

            <ThemedButton title={trackingEnabled ? '영상 만들기' : '새로 만들기'} onPress={() => router.push('/record-selection')} />

            {rest.length > 0 && (
              <View style={styles.sectionRow}>
                <Text style={styles.sectionLabel}>MY RUNARY</Text>
              </View>
            )}
          </View>
        }
        renderItem={({ item }) => (
          <Pressable style={{ width: gridSize }} onPress={() => router.push(`/result/${item.id}`)}>
            <View style={styles.gridThumb}>
              <RouteThumbnail
                points={item.track.coordinates}
                preset={item.preset}
                routeStyle={item.routeStyle} handDrawing={item.handDrawing}
                transform={item.transform}
                smoothOptions={item.smoothOptions}
                size={gridSize}
                run={item.run}
                stampConfig={item.stampConfig}
                backgroundImagePath={item.backgroundImagePath}
                framing="content"
              />
            </View>
            <View style={styles.gridMeta}>
              <Text style={styles.gridLabel}>{(item.distanceMeters / 1000).toFixed(2)} km</Text>
              <Text style={styles.gridDate}>{isSampleRun(item.run) ? '샘플 기록 · ' : ''}{item.runDate.slice(0, 10)}</Text>
            </View>
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}

const HERO_SIZE = 330;

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.bg },
  list: { paddingHorizontal: 24, paddingBottom: 40, gap: Spacing.sm },
  headerBlock: { gap: Spacing.md, paddingTop: 8 },
  titleRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  titleRowCenter: { alignItems: 'center' },
  title: { fontFamily: Fonts.sansBold, fontSize: 26, color: Colors.text, letterSpacing: -0.6 },
  accountButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  archiveCount: {
    fontFamily: Fonts.sans,
    fontSize: 10,
    letterSpacing: 1.4,
    color: Colors.textMuted,
  },
  draftBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: Colors.accent,
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 13,
  },
  draftLabel: { fontFamily: Fonts.sansBold, fontSize: 13.5, color: Colors.accent },
  draftMeta: { fontFamily: Fonts.sans, fontSize: 10, color: Colors.textMuted, marginTop: 3 },
  draftChevron: { color: Colors.accent, fontSize: 15 },
  heroCard: {
    borderRadius: Radius.card,
    overflow: 'hidden',
    backgroundColor: Colors.bgCard,
    alignItems: 'center',
  },
  heroMeta: {
    width: '100%',
    padding: 16,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
  },
  heroDistance: { fontFamily: Fonts.sansBold, fontSize: 34, color: Colors.text, letterSpacing: -1.2 },
  heroUnit: { fontFamily: Fonts.sans, fontSize: 15, color: Colors.textMuted, letterSpacing: 0 },
  heroDate: {
    fontFamily: Fonts.sans,
    fontSize: 10,
    letterSpacing: 1,
    color: Colors.textMuted,
    marginTop: 2,
  },
  playButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playIcon: { color: Colors.accentText, fontSize: 12, marginLeft: 2 },
  emptyBox: {
    height: HERO_SIZE,
    borderRadius: Radius.card,
    borderWidth: 1,
    borderColor: Colors.border,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  emptyTitle: { fontFamily: Fonts.sansBold, fontSize: 16, color: Colors.text },
  emptySub: { fontFamily: Fonts.sans, fontSize: 12, color: Colors.textMuted },
  sectionRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  sectionLabel: {
    fontFamily: Fonts.sans,
    fontSize: 10,
    letterSpacing: 1.4,
    color: Colors.textMuted,
  },
  row: { gap: Spacing.sm },
  gridThumb: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: Colors.bgCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridMeta: { paddingTop: 8, paddingBottom: 8, gap: 3 },
  gridDate: { fontFamily: Fonts.sans, fontSize: 10, color: Colors.textMuted },
  gridLabel: {
    fontFamily: Fonts.sans,
    fontSize: 10,
    color: Colors.text,
  },
});
