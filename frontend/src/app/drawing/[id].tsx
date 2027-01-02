import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BoardCell, HIDDEN_HEIGHT, Seat, cellHeight } from '@/components/board-cell';
import { CreateSheet, type CreatedNext } from '@/components/create-sheet';
import { InviteSheet } from '@/components/invite-sheet';
import { Loading } from '@/components/loading';
import { PushAskSheet } from '@/components/push-ask-sheet';
import { RenameDialog } from '@/components/rename-dialog';
import { HeaderMore, ScreenHeader } from '@/components/screen-header';
import { BigButton, BottomSheet, CenterDialog, DialogText, MenuRow } from '@/components/sheet';
import { BottomToast, type ToastContent } from '@/components/toast';
import { CONTACT_URL } from '@/constants/contact';
import { Colors, Fonts, Spacing } from '@/constants/theme';
import { useBoard } from '@/hooks/use-board';
import { useToday } from '@/hooks/use-on-show';
import { onBoardChange, tellBoardChange } from '@/lib/board-changes';
import {
  canInvite, canShare, errorText, getBoard, leaveBoard, myCell, renameBoard, seeCheers, unhideCell, type BoardView, type CellAt, type CellView,
} from '@/lib/drawing';
import { forgetCachedBoard } from '@/lib/drawing-cache';
import { goBackOrRunaries, goRunaries } from '@/lib/navigation';
import { requestDelete } from '@/lib/pending-delete';
import { allowPush, claimPushAsk } from '@/lib/push';
import { boardName, boardStatus, dayText, notStarted, revealed, seatText } from '@/lib/runaries';
import { markSeen } from '@/lib/seen-boards';

// FRD: docs/specs/frd/group-drawing.md §4 모인 화면, §7 이름 바꾸기와 나가기, §8 같은 친구들과 한 번 더, §10 숨기기, §16 알림

const GAP = 12;
const PAD = Spacing.md;

/** 끝난 것은 여기서 열어 보기만 해도 `완성`과 `새 응원` 표시를 뗀다(FRD §1 지난 러너리즈). */
async function openBoard(id: string): Promise<BoardView> {
  const board = await getBoard(id);
  if (board.closed) {
    void markSeen(id);
    if (myCell(board)?.cheers?.length) void seeCheers(id).then(() => tellBoardChange({ id, type: 'cheersSeen' }), () => {});
  }
  return board;
}

type Open = 'menu' | 'rename' | 'leave' | 'invite' | 'again' | 'new' | 'push' | { hidden: CellAt } | null;
/** 만들고 들어왔을 때 알릴 것 */
const ARRIVED: Partial<Record<CreatedNext, string>> = {
  copied: '초대를 복사했어요', again: '시작. 친구들에게도 알렸어요', already: '친구가 먼저 시작했어요',
};

export default function BoardScreen() {
  const { id, copied, arrived, uploaded } = useLocalSearchParams<{ id: string; copied?: string; arrived?: CreatedNext; uploaded?: string }>();
  // 다른 러너리즈로 바꿔 열면 스크롤, 메뉴, 알림을 처음부터 시작한다
  return <Board key={id} id={id} arrived={arrived ?? (copied ? 'copied' : undefined)} uploaded={!!uploaded} />;
}

function Board({ id, arrived, uploaded }: { id: string; arrived?: CreatedNext; uploaded: boolean }) {
  const { width: screenWidth } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { board, token, error, reload } = useBoard(id, openBoard);
  const today = useToday();
  const [open, setOpen] = useState<Open>(null);
  const [busy, setBusy] = useState(false);
  const [footer, setFooter] = useState(0);
  const [seen, setSeen] = useState(0);
  const arrivedText = arrived && ARRIVED[arrived];
  const [toast, setToast] = useState<ToastContent | null>(arrivedText ? { key: 0, title: arrivedText } : null);
  const toastKey = useRef(0);
  const [leaveError, setLeaveError] = useState('');

  const show = (content: Omit<ToastContent, 'key'>) => setToast({ ...content, key: ++toastKey.current });
  const showAgain = async (cell: CellAt) => {
    setOpen(null);
    try { await unhideCell(id, cell); void reload(); } catch (e) { show({ title: errorText(e), icon: 'alert' }); }
  };
  const showAgainRef = useRef(showAgain);
  useEffect(() => { showAgainRef.current = showAgain; });
  // 처음 올리고 돌아왔다. 다른 창을 열었으면 그 위에 겹치지 않는다
  useEffect(() => {
    if (!uploaded) return;
    let alive = true;
    void claimPushAsk(id).then((ask) => { if (ask && alive) setOpen((now) => now ?? 'push'); });
    return () => { alive = false; };
  }, [uploaded, id]);
  // 친구 러닝 화면에서 숨기고 돌아왔거나, 보는 중에 알림이 왔다
  useEffect(() => onBoardChange((change) => {
    if (change.id !== id) return;
    if (change.type === 'news') { void reload(); return; }
    if (change.type !== 'hidden') return;
    setToast({
      key: ++toastKey.current, title: `${change.name}님의 러닝 숨김`, icon: 'none', actionLabel: '되돌리기',
      onAction: () => { void showAgainRef.current(change); },
    });
  }), [id, reload]);

  // 화면에 들어온 칸부터 한 번씩 그린다. 스크롤해서 처음 보이는 칸은 그때 그린다
  const width = screenWidth - PAD * 2;
  const place = useRef({ y: 0, view: 0, list: 0 });
  const heights = board ? rowsOf(board).map((row) => (row.type === 'cell' && row.cell.hidden ? HIDDEN_HEIGHT : cellHeight(width))) : [];
  const look = (change: Partial<{ y: number; view: number; list: number }>) => {
    place.current = { ...place.current, ...change };
    const { y, view, list } = place.current;
    if (view === 0 || list === 0) return;
    const count = revealed(heights, GAP, y + view - list);
    setSeen((now) => Math.max(now, count));
  };

  if (!board) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top }]}>
        <ScreenHeader onBack={goBackOrRunaries} />
        <View style={styles.center}>
          {error ? <><Text style={styles.sub}>{error}</Text><BigButton title="다시 시도" tone="text" onPress={() => { void reload(); }} /></>
            : <Loading label="러너리즈 불러오는 중" />}
        </View>
      </View>
    );
  }

  const mine = myCell(board);
  const future = notStarted(board, today);

  const upload = () => router.push({ pathname: '/drawing/pick', params: { id } });
  const onCell = (cell: CellView) => {
    if (cell.mine) router.push({ pathname: '/drawing/run', params: { id, slot: 'me' } });
    else if (cell.hidden) setOpen({ hidden: cell });
    else router.push({ pathname: '/drawing/run', params: { id, slot: String(cell.slot), ...(cell.key ? { cell: cell.key } : {}) } });
  };
  const created = (next: BoardView, how: CreatedNext) => {
    setOpen(null);
    router.replace({ pathname: '/drawing/[id]', params: { id: next.id, arrived: how } });
    if (how === 'pick') router.push({ pathname: '/drawing/pick', params: { id: next.id } });
  };
  const leave = async () => {
    if (busy) return;
    setBusy(true); setLeaveError('');
    try {
      await leaveBoard(id);
      await forgetCachedBoard(id);
      setOpen(null);
      goRunaries();
      tellBoardChange({ id, type: 'left' });
    } catch (e) { setLeaveError(errorText(e)); setBusy(false); }
  };
  const removeFromMine = () => {
    // 되돌릴 수 있는 토스트는 러너리즈 탭에서 보인다
    setOpen(null);
    goRunaries();
    requestDelete([{ kind: 'board', id }]);
  };

  // 아래의 주황 버튼 하나. 끝난 뒤에는 그 아래에 한 번 더를 둔다
  const save = canShare(board) && { title: '저장하고 공유하기', go: () => router.push({ pathname: '/drawing/result', params: { id } }) };
  const invite = canInvite(board) && { title: '친구 초대하기', go: () => setOpen('invite') };
  const main = future ? invite : board.closed ? save : !mine ? { title: '내 러닝 올리기', go: upload } : save || invite;
  // 함께 들어갈 친구는 서버가 정한다. 기기에 둔 옛 모습이라 아직 모르면 버튼을 두지 않는다
  const next = !board.closed ? null
    : board.nextBoardId ? { title: '새로 시작한 러너리즈 열기', go: () => router.push(`/drawing/${board.nextBoardId}`) }
    : !board.againWith ? null
    : board.againWith.length > 0 ? { title: '같은 친구들과 한 번 더', go: () => setOpen('again') }
    : { title: '새로 시작', go: () => setOpen('new') };

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <ScreenHeader onBack={goBackOrRunaries} right={<HeaderMore onPress={() => setOpen('menu')} />} />
      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false} scrollEventThrottle={32}
        onLayout={(e) => look({ view: e.nativeEvent.layout.height })} onScroll={(e) => look({ y: e.nativeEvent.contentOffset.y })}
        onContentSizeChange={() => look({})}>
        <View style={styles.top}>
          <View style={{ flex: 1 }}>
            <Text lineBreakStrategyIOS="hangul-word" numberOfLines={2} accessibilityRole="header" style={styles.title}>{boardName(board, today)}</Text>
            <Text style={styles.sub}>{boardStatus(board, today)}</Text>
          </View>
          {invite && (
            <Pressable onPress={invite.go} accessibilityRole="button" accessibilityLabel="친구 초대하기" hitSlop={6}
              style={({ pressed }) => [styles.chip, pressed && { opacity: 0.6 }]}>
              <Text style={styles.chipText}>+ 초대</Text>
            </Pressable>
          )}
        </View>
        {!!error && (
          <Pressable onPress={() => { void reload(); }} accessibilityRole="button" style={styles.stale}>
            <Text style={styles.sub}>최신 내용을 불러오지 못했어요 · <Text style={{ color: Colors.accent }}>다시 시도</Text></Text>
          </Pressable>
        )}
        <View style={{ gap: GAP }} onLayout={(e) => look({ list: e.nativeEvent.layout.y })}>
          {rowsOf(board).map((row, i) => {
            if (row.type === 'cell') {
              // 다시 꾸미면 새 모습으로 한 번 더 그린다
              return <BoardCell key={`${row.cell.slot}-${row.cell.record?.startedAt}-${row.cell.routeStyle}`} cell={row.cell} width={width} token={token}
                seen={i < seen} onPress={onCell} />;
            }
            if (row.type === 'mySeat') {
              return <Seat key="mine" mine name="내 자리" width={width} onPress={future ? undefined : upload}
                text={future ? `${dayText(board.startDate)}부터 올릴 수 있어요` : '눌러서 러닝 올리기'} />;
            }
            return <Seat key={`seat-${row.key}`} name={row.name} text={seatText(board.id, row.key, today, board.closed)} width={width} />;
          })}
        </View>
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12) }]} onLayout={(e) => setFooter(e.nativeEvent.layout.height)}>
        {main && <BigButton title={main.title} onPress={main.go} />}
        {next && <BigButton title={next.title} tone={main ? 'gray' : 'primary'} onPress={next.go} />}
      </View>

      <BottomSheet visible={open === 'menu'} onClose={() => setOpen(null)}>
        <View>
          <MenuRow center title="이름 바꾸기" onPress={() => setOpen('rename')} />
          {board.closed ? <MenuRow center danger title="내 목록에서 삭제" onPress={removeFromMine} />
            : <MenuRow center danger title="나가기" onPress={() => { setLeaveError(''); setOpen('leave'); }} />}
          <MenuRow center title="닫기" onPress={() => setOpen(null)} />
        </View>
      </BottomSheet>
      <BottomSheet visible={typeof open === 'object' && open !== null} onClose={() => setOpen(null)}>
        <View>
          <MenuRow center title="다시 보기" onPress={() => { if (typeof open === 'object' && open) void showAgain(open.hidden); }} />
          <MenuRow center title="문의하기" onPress={() => { setOpen(null); void Linking.openURL(CONTACT_URL); }} />
          <MenuRow center title="닫기" onPress={() => setOpen(null)} />
        </View>
      </BottomSheet>
      <CenterDialog visible={open === 'leave'} onClose={() => { if (!busy) setOpen(null); }} title={`${boardName(board, today)}에서\n나갈까요?`}>
        <DialogText>{leaveError || (mine ? '올린 러닝도 함께 지워지고,\n친구들 화면에서도 사라져요.' : '내 자리가 사라져요.\n초대 링크로 다시 들어올 수 있어요.')}</DialogText>
        <BigButton title="나가기" busy={busy} onPress={() => { void leave(); }} />
        <BigButton title="그대로 있을게요" tone="text" disabled={busy} onPress={() => setOpen(null)} />
      </CenterDialog>
      {open === 'rename' && (
        <RenameDialog initial={boardName(board, today)} onClose={() => setOpen(null)}
          onSave={async (name) => {
            const renamed = await renameBoard(id, name);
            tellBoardChange({ id, type: 'name', name: renamed.name });
            setOpen(null);
            void reload();
          }} />
      )}
      <InviteSheet board={board} today={today} visible={open === 'invite'} onClose={() => setOpen(null)}
        onCopied={(ok) => show(ok ? { title: '초대를 복사했어요' } : { title: '초대를 복사하지 못했어요', icon: 'alert' })} />
      <CreateSheet visible={open === 'again' || open === 'new'} again={open === 'again' ? { id, name: board.firstName ?? null, friends: board.againWith ?? [] } : undefined}
        onClose={() => setOpen(null)} onCreated={created} />
      <PushAskSheet visible={open === 'push'} onAnswer={(yes) => { setOpen(null); if (yes) void allowPush(); }} />
      <BottomToast toast={toast} onHide={(key) => setToast((now) => (now?.key === key ? null : now))} bottomOffset={footer - insets.bottom} />
    </View>
  );
}

type RowItem = { type: 'cell'; cell: CellView } | { type: 'mySeat' } | { type: 'seat'; key: string; name: string };
/** 위에서부터 내 칸(없으면 내 자리), 올린 순서대로 친구 칸, 아직 안 올린 친구의 자리. 끝났으면 내 빈 자리도 맨 아래다. */
function rowsOf(board: BoardView): RowItem[] {
  const mine = myCell(board);
  const cells = board.cells.filter((c) => !c.mine).sort((a, b) => a.slot - b.slot);
  return [
    ...(mine ? [{ type: 'cell', cell: mine } as const] : board.closed ? [] : [{ type: 'mySeat' } as const]),
    ...cells.map((cell) => ({ type: 'cell', cell }) as const),
    ...(board.waiting ?? []).map(({ key, name }) => ({ type: 'seat', key, name }) as const),
    ...(!mine && board.closed ? [{ type: 'seat', key: board.myKey ?? '', name: '나' } as const] : []),
  ];
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.md, paddingHorizontal: Spacing.lg },
  body: { paddingHorizontal: PAD, paddingTop: 4, paddingBottom: Spacing.md, gap: 14 },
  top: { flexDirection: 'row', alignItems: 'flex-end', gap: 12 },
  title: { fontFamily: Fonts.sansBold, fontSize: 26, lineHeight: 34, color: Colors.text },
  sub: { fontFamily: Fonts.sans, fontSize: 15, lineHeight: 21, color: Colors.textMuted },
  chip: { height: 40, borderRadius: 20, paddingHorizontal: 14, justifyContent: 'center', backgroundColor: 'rgba(237,241,245,0.08)' },
  chipText: { fontFamily: Fonts.sansBold, fontSize: 14, color: Colors.text },
  stale: { minHeight: 32, justifyContent: 'center' },
  footer: { paddingHorizontal: PAD, paddingTop: Spacing.sm, gap: 10 },
});
