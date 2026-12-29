import { router, useFocusEffect } from 'expo-router';
import * as FileSystem from 'expo-file-system/legacy';
import { SymbolView } from 'expo-symbols';
import * as Clipboard from 'expo-clipboard';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, Alert, AppState, FlatList, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { StartupLoading } from '@/components/startup-loading';
import { ArchiveTile } from '@/components/archive-tile';
import { CreateSheet, type CreatedNext } from '@/components/create-sheet';
import { HealthConsentSheet } from '@/components/health-consent-sheet';
import { RecapBanner } from '@/components/recap-banner';
import { RenameDialog } from '@/components/rename-dialog';
import { RunariesCard } from '@/components/runaries-card';
import { BottomSheet, MenuRow } from '@/components/sheet';
import { BottomToast, type ToastContent } from '@/components/toast';
import { AppPermissionsLink } from '@/components/internal-run-entry';
import { PrivacyPolicyLink } from '@/components/privacy-policy-link';
import { ThemedButton } from '@/components/ui';
import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import { hasConnectedOnce, markConnectedOnce } from '@/lib/connection-store';
import { getDraft, type Draft } from '@/lib/draft-store';
import { listResults, type SavedResult } from '@/lib/results-store';
import { isSampleRun } from '@/lib/sample-run';
import { useCreationFlow } from '@/state/creation-flow';
import { useMyBoards } from '@/hooks/use-my-boards';
import { accountEnabled, checkSession, getSavedToken, isLoggedIn, onSessionLost } from '@/lib/account';
import { answerHealthConsent, startBackup, useBackupState } from '@/lib/backup';
import { onBoardChange, tellBoardChange } from '@/lib/board-changes';
import { inviteIdFromText, renameBoard, type BoardView } from '@/lib/drawing';
import {
  commitDelete, deleteState, dismissFailed, finishStoredDeletes, onDeleteState, requestDelete, retryDelete, undoDelete,
} from '@/lib/pending-delete';
import { getPendingInvite } from '@/lib/pending-invite';
import {
  archiveItems, archiveRows, boardName, deletedText, keyOf, koreaToday, splitByToday,
  type ArchiveItem, type ArchiveRow, type ArchiveTab,
} from '@/lib/runaries';
import { isFresh, seenBoards } from '@/lib/seen-boards';
import { TAB_BAR_HEIGHT, useHomeTabs } from '@/state/home-tabs';
import { trackingEnabled } from '../../../modules/run-tracking/src/RunTracking';

// 홈과 보관함 FRD §1, 합동 그리기 FRD §1 진입.
// 위에서부터 리캡 배너 → 러너리즈 카드(진행 중인 것) → 이어서 만들기(있을 때만) → 영상 만들기 → 내 영상과 지난 러너리즈의 달별 목록.
// 목록은 최신순 한 줄기이고 끝까지 내리면 이어서 받는다. 삭제는 확인 창 대신 5초 동안 되돌릴 수 있다.

const TABS: { id: ArchiveTab; label: string }[] = [
  { id: 'all', label: '전체' }, { id: 'video', label: '내 영상' }, { id: 'board', label: '러너리즈' },
];
const PAD = 16;
const GAP = 14;
const NONE: ReadonlySet<string> = new Set();

export default function HomeScreen() {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const tileWidth = Math.max(1, Math.floor((width - PAD * 2 - GAP) / 2));
  const { setSelecting } = useHomeTabs();
  const [results, setResults] = useState<SavedResult[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  // 방금 로그인하고 온 홈은 다시 확인하지 않는다. 시작 화면이 한 번 더 보이지 않는다
  const [checkedConnection, setCheckedConnection] = useState(() => isLoggedIn());
  const { loadDraft } = useCreationFlow();
  /** 결과물을 한 번이라도 읽었는지. 읽기 전에는 `아직 만든 결과물이 없어요`를 보이지 않는다 */
  const [resultsRead, setResultsRead] = useState(false);
  /** 아직 읽지 않았으면 undefined */
  const [savedToken, setToken] = useState<string | null | undefined>(undefined);
  const token = savedToken ?? null;
  const [seen, setSeen] = useState<ReadonlySet<string>>(NONE);
  const [today, setToday] = useState(() => koreaToday());
  const [tab, setTab] = useState<ArchiveTab>('all');
  /** 고르는 중이면 고른 것들. 아니면 null */
  const [selected, setSelected] = useState<ReadonlySet<string> | null>(null);
  const [creating, setCreating] = useState(false);
  const [menu, setMenu] = useState<BoardItem | null>(null);
  const [renaming, setRenaming] = useState<BoardItem | null>(null);
  const [notice, setNotice] = useState<ToastContent | null>(null);
  const noticeKey = useRef(0);
  const deletes = useSyncExternalStore(onDeleteState, deleteState);
  // 로그인한 뒤에만 목록을 묻는다. "나중에 하기"로 넘어온 실행이면 카드의 버튼이 로그인으로 보낸다
  const loggedIn = checkedConnection && accountEnabled && !!token;
  const mine = useMyBoards(loggedIn);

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
  // 먼저 열어 둔 뒤에 서버가 로그인을 거절했다. 다시 확인해 로그인 화면으로 간다
  useEffect(() => onSessionLost(() => setCheckedConnection(false)), []);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      listResults().then(value => { if (alive) { setResults(value); setResultsRead(true); } });
      getDraft().then(value => { if (alive) setDraft(value); });
      // 로그인 확인이 끝나기 전에 읽으면 로그인하지 않은 것으로 남아 소개 카드가 잠깐 비친다
      if (checkedConnection) getSavedToken().then(value => { if (alive) setToken(isLoggedIn() ? value : null); });
      seenBoards().then(value => { if (alive) setSeen(value); });
      setToday(koreaToday());
      return () => { alive = false; };
    }, [checkedConnection])
  );
  // 고르다가 다른 화면으로 가면 고르기를 끝낸다. 숨긴 하단 탭도 돌아온다
  useFocusEffect(useCallback(() => () => setSelected(null), []));
  const selecting = selected !== null;
  useEffect(() => { setSelecting(selecting); }, [selecting, setSelecting]);
  // 로그인하기 전에 누른 초대가 있으면 이어서 연다(FRD §3). 초대 화면이 기억을 지우고 바로 함께하게 한다
  useFocusEffect(useCallback(() => {
    if (!checkedConnection || !isLoggedIn()) return;
    let alive = true;
    getPendingInvite().then((invite) => { if (alive && invite) router.push(`/drawing/invite/${invite.id}`); });
    return () => { alive = false; };
  }, [checkedConnection]));
  // 로그인 FRD §5-0: 올릴 러닝 기록이 있으면 저장해도 되는지 한 번 묻는다. 초대를 받고 온 길이면 초대가 먼저다
  // 답하지 않고 닫으면 다음에 앱을 열 때 다시 묻는다
  const { needsConsent } = useBackupState();
  const [consent, setConsent] = useState<'wait' | 'ask' | 'later'>('wait');
  useFocusEffect(useCallback(() => {
    if (!checkedConnection || !needsConsent) return;
    let alive = true;
    getPendingInvite().then((invite) => { if (alive && !invite) setConsent((now) => (now === 'wait' ? 'ask' : now)); });
    return () => { alive = false; };
  }, [checkedConnection, needsConsent]));
  // 되돌릴 시간이 남은 채 앱을 벗어나면 그때 지운다. 꺼져서 못 지운 것은 열 때 마저 지운다
  useEffect(() => {
    if (!checkedConnection) return;
    void finishStoredDeletes();
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'background') void commitDelete();
      else if (next === 'active') setToday(koreaToday());
    });
    return () => sub.remove();
  }, [checkedConnection]);

  const show = (content: Omit<ToastContent, 'key'>) => setNotice({ ...content, key: --noticeKey.current });
  // 모인 화면에서 나가고 돌아왔다
  useEffect(() => onBoardChange((change) => {
    if (change.type === 'left') setNotice({ key: --noticeKey.current, title: '러너리즈에서 나감', icon: 'none' });
  }), []);
  const { page, error: boardsError, moreFailed } = mine;
  const { ongoing, ended } = useMemo(
    () => splitByToday(page?.ongoing ?? [], page?.ended ?? [], today), [page, today]);
  const videos = results.filter((r) => !deletes.gone.has(`video:${r.id}`));
  const boards = ended.filter((b) => !deletes.gone.has(`board:${b.id}`));
  const showTabs = loggedIn && videos.length > 0 && boards.length > 0;
  const tabNow = showTabs ? tab : 'all';
  const more = !!page?.next && tabNow !== 'video';
  // 이어서 받지 못했으면 받은 것만으로 끝까지 보인다. 내 영상이 가려지지 않게 한다
  const items = archiveItems({ videos, boards, tab: tabNow, more: more && !boardsError && !moreFailed });
  const rows: Row[] = [
    { type: 'tabs' },
    // 처음부터 받지 못한 것은 위의 카드가 이미 알리고 있다
    ...(moreFailed && !boardsError ? [{ type: 'notice' } as const] : []),
    ...archiveRows(items, more),
    ...(items.length > 0 ? [{ type: 'end' } as const] : []),
  ];

  const openItem = (item: ArchiveItem) => {
    if (selected) {
      const next = new Set(selected);
      if (!next.delete(keyOf(item))) next.add(keyOf(item));
      setSelected(next);
    } else if (item.kind === 'video') router.push(`/result/${item.id}`);
    else router.push(`/drawing/${item.id}`);
  };
  const remove = (targets: ArchiveItem[]) => {
    setNotice(null);
    setSelected(null);
    requestDelete(targets.map(({ kind, id }) => ({ kind, id })));
  };
  // 러너리즈를 쓰려면 로그인해야 한다
  const withLogin = (go: () => void) => { if (accountEnabled && !isLoggedIn()) router.push('/account/login'); else go(); };
  const paste = async () => {
    const id = inviteIdFromText(await Clipboard.getStringAsync().catch(() => ''));
    if (id) router.push(`/drawing/invite/${id}`);
    else show({ title: '복사한 초대가 없어요', icon: 'none' });
  };
  const upload = (id: string) => {
    // 올리지 않고 뒤로 가면 모인 화면이 나온다. 몇 번째 칸인지는 서버가 정한다
    router.push(`/drawing/${id}`);
    router.push({ pathname: '/drawing/pick', params: { id } });
  };
  const created = (board: BoardView, next: CreatedNext) => {
    setCreating(false);
    router.push({ pathname: '/drawing/[id]', params: { id: board.id, ...(next === 'copied' ? { copied: '1' } : {}) } });
    if (next === 'pick') router.push({ pathname: '/drawing/pick', params: { id: board.id } });
  };

  const toast: ToastContent | null = deletes.pending
    ? { key: deletes.pending.key, title: deletedText(deletes.pending.items), icon: 'none', actionLabel: '되돌리기', onAction: undoDelete }
    : deletes.failed
      ? { key: deletes.failed.key, title: `${deletes.failed.items.length}개를 삭제하지 못했어요`, icon: 'alert', actionLabel: '다시 시도', onAction: retryDelete }
      : notice;
  const hideToast = (key: number) => {
    void commitDelete(key);
    dismissFailed(key);
    setNotice((now) => (now?.key === key ? null : now));
  };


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

  const renderRow = ({ item: row }: { item: Row }) => {
    switch (row.type) {
      case 'tabs':
        // 지난 러너리즈를 아직 받지 못했으면 없다고 말하지 않는다
        if (!resultsRead || savedToken === undefined || (items.length === 0 && loggedIn && !page)) return <View />;
        return items.length === 0 && !showTabs ? <View style={styles.empty}>
          <Text style={styles.emptyTitle}>아직 만든 결과물이 없어요</Text>
          <Text style={styles.emptySub}>러닝 기록을 가져오거나 샘플로 먼저 만들어 보세요.</Text>
        </View> : (
          <View style={styles.tabs}>
            {showTabs ? (
              <View style={styles.tabList} accessibilityRole="tablist">
                {TABS.map((t) => (
                  <Pressable key={t.id} onPress={() => setTab(t.id)} disabled={selecting && t.id !== tabNow} accessibilityRole="tab"
                    accessibilityState={{ selected: t.id === tabNow, disabled: selecting && t.id !== tabNow }}
                    style={[styles.tab, t.id === tabNow && styles.tabOn, selecting && t.id !== tabNow && { opacity: 0.35 }]}>
                    <Text style={[styles.tabText, t.id === tabNow && styles.tabTextOn]}>{t.label}</Text>
                  </Pressable>
                ))}
              </View>
            ) : <Text style={styles.sectionLabel}>MY RUNARY</Text>}
            {items.length > 0 && (
              <Pressable onPress={() => setSelected(selecting ? null : NONE)} accessibilityRole="button" style={styles.select}>
                <Text style={styles.selectText}>{selecting ? '취소' : '선택'}</Text>
              </Pressable>
            )}
          </View>
        );
      case 'notice':
        return (
          <View style={styles.notice} accessibilityRole="alert">
            <Text style={styles.noticeText}>러너리즈를 불러오지 못했어요</Text>
            <Pressable onPress={mine.loadMore} accessibilityRole="button" hitSlop={12}>
              <Text style={styles.noticeRetry}>다시 시도</Text>
            </Pressable>
          </View>
        );
      case 'month':
        return (
          <View style={styles.month}>
            <Text style={styles.monthText} accessibilityRole="header">{row.title}</Text>
            {row.count !== null && <Text style={styles.monthCount}>{row.count}개</Text>}
          </View>
        );
      case 'pair':
        return (
          <View style={styles.pair}>
            {row.items.map((item) => (
              <ArchiveTile key={keyOf(item)} item={item} width={tileWidth} token={token} today={today}
                picked={selected ? selected.has(keyOf(item)) : null}
                fresh={item.kind === 'board' && isFresh(item.board, seen, today)}
                onPress={openItem} onMore={(x) => { if (x.kind === 'board') setMenu(x); }} />
            ))}
          </View>
        );
      case 'end':
        return more && !boardsError && !moreFailed
          ? <ActivityIndicator color={Colors.textMuted} style={styles.end} accessibilityLabel="지난 러너리즈 불러오는 중" />
          : <Text style={[styles.endText, styles.end]}>여기가 첫 기록이에요</Text>;
    }
  };

  return (
    <View style={styles.safeArea}>
      {/* SafeAreaView는 한 박자 늦게 여백을 잡아 제목이 상태 표시줄과 겹쳐 보인다 */}
      <View style={[styles.safeArea, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]}>
        <FlatList
          data={rows}
          keyExtractor={(row) => ('key' in row ? `${row.type}:${row.key}` : row.type)}
          renderItem={renderRow}
          stickyHeaderIndices={items.length > 0 ? STICKY : undefined}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          onEndReached={more ? mine.loadMore : undefined}
          onEndReachedThreshold={0.6}
          initialNumToRender={6} windowSize={7}
          ListFooterComponent={<View><AppPermissionsLink /><PrivacyPolicyLink /></View>}
          ListHeaderComponent={
            <View style={styles.headerBlock}>
              <View style={[styles.titleRow, accountEnabled && styles.titleRowCenter]}>
                <Text style={styles.title}>Runary</Text>
                {/* 로그인 FRD §2-1 내 계정 화면. 아이콘만 둔다. 서버 주소가 있는 빌드에서만 ARCHIVE 라벨 자리를 대신한다 */}
                {accountEnabled ? (
                  // "나중에 하기"로 넘어온 실행이면 로그인부터 한다
                  <Pressable onPress={() => withLogin(() => router.push('/account'))}
                    accessibilityRole="button" accessibilityLabel="내 계정"
                    style={({ pressed }) => [styles.accountButton, pressed && { opacity: 0.6 }]}>
                    <SymbolView name="person" size={22} tintColor={Colors.text} />
                  </Pressable>
                ) : (
                  <Text style={styles.archiveCount}>ARCHIVE · {results.length}</Text>
                )}
              </View>

              {/* 리캡 PRD: 로그인이 필수라 서버가 있는 빌드에서만 보인다 */}
              {accountEnabled && <RecapBanner onPress={() => withLogin(() => router.push('/recap'))} />}

              {accountEnabled && (
                <RunariesCard boards={loggedIn || savedToken === undefined ? (page ? ongoing : null) : NO_BOARDS} hasAny={ongoing.length > 0 || boards.length > 0}
                  today={today} token={token} slow={mine.slow} error={boardsError} onRetry={mine.reload}
                  onNew={() => withLogin(() => setCreating(true))} onPaste={() => { void paste(); }}
                  onOpen={(id) => router.push(`/drawing/${id}`)} onUpload={upload} />
              )}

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

              <ThemedButton title={trackingEnabled ? '영상 만들기' : '새로 만들기'} onPress={() => router.push('/record-selection')} />
            </View>
          }
        />
      </View>

      {/* 하단 탭과 같은 높이라 화면이 움직이지 않는다 */}
      {selected && (
        <View style={[styles.selectBar, { height: TAB_BAR_HEIGHT + insets.bottom }]}>
          <Pressable disabled={selected.size === 0} accessibilityRole="button" accessibilityState={{ disabled: selected.size === 0 }}
            onPress={() => remove(items.filter((x) => selected.has(keyOf(x))))}
            style={[styles.selectDelete, selected.size === 0 && { opacity: 0.35 }]}>
            <Text style={styles.selectDeleteText}>{selected.size === 0 ? '삭제' : `${selected.size}개 삭제`}</Text>
          </Pressable>
        </View>
      )}

      <HealthConsentSheet visible={needsConsent && consent === 'ask'} onAnswer={answerHealthConsent} onClose={() => setConsent('later')} />
      <CreateSheet visible={creating} onClose={() => setCreating(false)} onCreated={created} />
      <BottomSheet visible={!!menu} onClose={() => setMenu(null)}>
        <Text numberOfLines={1} style={styles.menuTitle}>{menu ? boardName(menu.board, today) : ''}</Text>
        <View>
          <MenuRow title="이름 바꾸기" onPress={() => { setRenaming(menu); setMenu(null); }} />
          <MenuRow title="내 목록에서 삭제" danger onPress={() => { if (menu) remove([menu]); setMenu(null); }} />
        </View>
      </BottomSheet>
      {renaming && (
        <RenameDialog key={renaming.id} initial={boardName(renaming.board, today)} onClose={() => setRenaming(null)}
          onSave={async (name) => {
            const b = await renameBoard(renaming.id, name);
            tellBoardChange({ id: renaming.id, type: 'name', name: b.name });
            setRenaming(null);
          }} />
      )}
      {/* 화면 아래는 하단 탭 바로 위다. 탭이 안전 영역을 차지하므로 그만큼 뺀다 */}
      <BottomToast toast={toast} onHide={hideToast}
        bottomOffset={selecting ? TAB_BAR_HEIGHT : trackingEnabled ? -insets.bottom : 0} />
    </View>
  );
}

type Row = ArchiveRow;
type BoardItem = Extract<ArchiveItem, { kind: 'board' }>;
const NO_BOARDS: never[] = [];
/** 머리말 다음 줄(탭)이 화면 위에 붙는다. */
const STICKY = [1];

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.bg },
  list: { paddingHorizontal: PAD, paddingBottom: 40 },
  headerBlock: { gap: 14, paddingTop: 8, paddingBottom: 2 },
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
  empty: {
    height: 150, marginTop: Spacing.md, borderRadius: Radius.card, borderWidth: 1, borderColor: Colors.border, borderStyle: 'dashed',
    alignItems: 'center', justifyContent: 'center', gap: 8,
  },
  emptyTitle: { fontFamily: Fonts.sansBold, fontSize: 16, color: Colors.text },
  emptySub: { fontFamily: Fonts.sans, fontSize: 12, color: Colors.textMuted },
  sectionLabel: { fontFamily: Fonts.sans, fontSize: 10, letterSpacing: 1.4, color: Colors.textMuted },
  // 목록을 내리면 화면 위에 붙는다. 아래 그림이 비치지 않게 좌우 여백까지 덮는다
  tabs: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 48, marginHorizontal: -PAD, paddingHorizontal: PAD + 2,
    backgroundColor: Colors.bg, borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  tabList: { flexDirection: 'row', gap: 22 },
  tab: { height: 48, justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabOn: { borderBottomColor: Colors.text },
  tabText: { fontFamily: Fonts.sansBold, fontSize: 15, color: Colors.textMuted },
  tabTextOn: { color: Colors.text },
  select: { height: 48, justifyContent: 'center', paddingLeft: 14 },
  selectText: { fontFamily: Fonts.sans, fontSize: 14, color: Colors.textMuted },
  notice: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 14 },
  noticeText: { fontFamily: Fonts.sans, fontSize: 13, color: Colors.textMuted },
  noticeRetry: { fontFamily: Fonts.sansBold, fontSize: 13, color: Colors.accent },
  month: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingTop: 18, paddingBottom: 12 },
  monthText: { fontFamily: Fonts.sansBold, fontSize: 19, color: Colors.text },
  monthCount: { fontFamily: Fonts.sans, fontSize: 13, color: Colors.textMuted },
  pair: { flexDirection: 'row', gap: GAP, paddingBottom: 18 },
  end: { paddingVertical: 18 },
  endText: { fontFamily: Fonts.sans, fontSize: 13, color: Colors.textMuted, textAlign: 'center' },
  selectBar: { backgroundColor: Colors.bg, borderTopWidth: 1, borderTopColor: Colors.border, alignItems: 'center', paddingTop: 6 },
  selectDelete: { height: 44, justifyContent: 'center', paddingHorizontal: 22 },
  selectDeleteText: { fontFamily: Fonts.sansBold, fontSize: 16, color: '#FF8A65' },
  menuTitle: { fontFamily: Fonts.sansBold, fontSize: 17, color: Colors.text },
});
