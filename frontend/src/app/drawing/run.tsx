import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RunFace } from '@/components/board-cell';
import { CheerBubbles, CheerButtons } from '@/components/cheers';
import { HeaderMore, ScreenHeader } from '@/components/screen-header';
import { BigButton, BottomSheet, CenterDialog, DialogText, MenuRow } from '@/components/sheet';
import { BottomToast, type ToastContent } from '@/components/toast';
import { CONTACT_URL } from '@/constants/contact';
import { Colors, Fonts, Spacing } from '@/constants/theme';
import { useBoard } from '@/hooks/use-board';
import { tellBoardChange } from '@/lib/board-changes';
import { cheersOf, isSameCell, myCheer, sendCheer, withMyCheer } from '@/lib/cheer';
import {
  DrawingError, REPORT_REASONS, errorText, getBoard, hideCell, myCell, removeCell, reportCell, seeCheers, withHidden, withoutCell, type CheerKind, type ReportReason,
} from '@/lib/drawing';
import { saveCachedBoard } from '@/lib/drawing-cache';

// FRD: docs/specs/frd/group-drawing.md §7 내 러닝, §10 신고·숨기기·문의, §15 응원
// 친구 러닝과 내 러닝. 러닝 하나가 화면을 꽉 채우고 받은 응원이 그 위에 얹힌다.

/** 내 러닝을 열면 받은 응원을 본 것이다. 보관함의 `새 응원`이 사라진다. */
async function openMine(id: string) {
  const board = await seeCheers(id);
  tellBoardChange({ id, type: 'cheersSeen' });
  return board;
}

type Open = 'menu' | 'reasons' | 'takeDown' | null;

export default function RunScreen() {
  const { id, slot, cell: key } = useLocalSearchParams<{ id: string; slot: string; cell?: string }>();
  const own = slot === 'me';
  // 번호는 그 친구가 내리면 다음에 올린 친구가 받는다. 누른 그 러닝인지 key로 본다
  const at = { slot: Number(slot), key };
  const insets = useSafeAreaInsets();
  const { board: loaded, token, error, reload, show } = useBoard(id, own ? openMine : getBoard);
  /** 여기서 누른 응원. 서버에서 받은 모습보다 먼저 보인다. undefined면 아직 누르지 않았다 */
  const [choice, setChoice] = useState<CheerKind | null | undefined>(undefined);
  const sent = useRef<CheerKind | null | undefined>(undefined);
  const turn = useRef(0);
  const [open, setOpen] = useState<Open>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [footer, setFooter] = useState(0);
  const [toast, setToast] = useState<ToastContent | null>(null);
  const toastKey = useRef(0);

  const board = loaded && choice !== undefined ? withMyCheer(loaded, at, choice) : loaded;
  // 뒤로 가면 모인 화면이 이 모습을 먼저 보인다
  useEffect(() => { if (board && choice !== undefined) void saveCachedBoard(board); }, [board, choice]);

  const say = (content: Omit<ToastContent, 'key'>) => setToast({ ...content, key: ++toastKey.current });
  const cell = board && (own ? myCell(board) : board.cells.find((c) => isSameCell(c, at) && !c.mine)) || null;
  const visible = cell && !cell.hidden && cell.record ? cell : null;

  if (!board || !visible) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top }]}>
        <ScreenHeader title={own ? '내 러닝' : undefined} />
        <View style={styles.center}>
          {board ? <Text style={styles.note}>지금은 볼 수 없는 러닝이에요</Text>
            : error ? <><Text style={styles.note}>{error}</Text><BigButton title="다시 시도" tone="text" onPress={() => { void reload(); }} /></>
            : <ActivityIndicator color={Colors.text} accessibilityLabel="러닝 불러오는 중" />}
        </View>
      </View>
    );
  }

  const name = visible.name ?? '';
  const picked = myCheer(visible);
  const cheer = async (kind: CheerKind) => {
    const next = picked === kind ? null : kind;
    const mine = ++turn.current;
    setChoice(next);
    try {
      await sendCheer(id, visible, next);
      sent.current = next;
    } catch (e) {
      // 그사이 또 눌렀으면 그 결과를 기다린다
      if (mine !== turn.current) return;
      setChoice(sent.current);
      if (gone(e)) return;
      say({ title: '응원을 보내지 못했어요', icon: 'alert' });
    }
  };
  /** 보는 사이 그 친구가 러닝을 내렸다. 새로 받으면 볼 수 없는 러닝이라고 나온다. */
  const gone = (e: unknown) => {
    if (!(e instanceof DrawingError) || e.code !== 'NO_CELL') return false;
    void reload();
    return true;
  };
  /** 창의 버튼 하나를 처리한다. 실패하면 창을 닫고 이유를 알린다. */
  const act = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true); setProblem('');
    try { await work(); setOpen(null); } catch (e) {
      if (open === 'takeDown') setProblem(errorText(e));
      else if (gone(e)) setOpen(null);
      else { setOpen(null); say({ title: errorText(e), icon: 'alert' }); }
    } finally { setBusy(false); }
  };
  const hide = () => act(async () => {
    await hideCell(id, visible);
    await saveCachedBoard(withHidden(board, visible.slot));
    setOpen(null);
    router.back();
    tellBoardChange({ id, type: 'hidden', slot: visible.slot, key: visible.key, name });
  });
  const report = (reason: ReportReason) => act(async () => {
    await reportCell(id, visible, reason);
    say({ title: '신고 접수', message: '운영팀이 확인할게요' });
  });
  const takeDown = () => act(async () => {
    await removeCell(id, visible.slot);
    show(withoutCell(board, visible.slot));
    setOpen(null);
    router.back();
  });

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <ScreenHeader title={own ? '내 러닝' : name} right={<HeaderMore onPress={() => { setProblem(''); setOpen('menu'); }} />} />
      <View style={styles.picture} onLayout={(e) => setSize({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}>
        {size.width > 0 && <RunFace cell={visible} name={name} width={size.width} height={size.height} token={token} play={1} />}
        <View style={styles.cheers} pointerEvents="box-none"><CheerBubbles cheers={cheersOf(visible)} /></View>
      </View>
      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12) }]} onLayout={(e) => setFooter(e.nativeEvent.layout.height)}>
        {!own ? <CheerButtons picked={picked} onPress={(kind) => { void cheer(kind); }} />
          : !board.closed && <BigButton title="다시 꾸미기" onPress={() => router.push({ pathname: '/drawing/pick', params: { id } })} />}
      </View>

      <BottomSheet visible={open === 'menu' || open === 'reasons'} onClose={() => { if (!busy) setOpen(null); }}>
        {open === 'reasons' && <Text style={styles.sheetTitle}>신고 사유</Text>}
        <View>
          {open === 'reasons' ? REPORT_REASONS.map((r) => <MenuRow key={r.id} center title={r.label} disabled={busy} onPress={() => { void report(r.id); }} />)
            : own ? <MenuRow center danger title="내리기" onPress={() => setOpen('takeDown')} /> : (
              <>
                <MenuRow center danger title="신고하기" disabled={busy} onPress={() => setOpen('reasons')} />
                <MenuRow center title="이 친구의 러닝 숨기기" disabled={busy} onPress={() => { void hide(); }} />
                <MenuRow center title="문의하기" disabled={busy} onPress={() => { setOpen(null); void Linking.openURL(CONTACT_URL); }} />
              </>
            )}
          <MenuRow center title={open === 'reasons' ? '취소' : '닫기'} disabled={busy} onPress={() => setOpen(null)} />
        </View>
      </BottomSheet>
      <CenterDialog visible={open === 'takeDown'} onClose={() => { if (!busy) setOpen(null); }} title="내 러닝을 내릴까요?">
        <DialogText>{problem || `올린 사진도 함께 지워지고,\n러닝 기록은 그대로 남아요.${board.closed ? '\n내리면 다시 올릴 수 없어요.' : ''}`}</DialogText>
        <BigButton title="내리기" busy={busy} onPress={() => { void takeDown(); }} />
        <BigButton title="그대로 둘게요" tone="text" disabled={busy} onPress={() => setOpen(null)} />
      </CenterDialog>
      <BottomToast toast={toast} onHide={(key) => setToast((now) => (now?.key === key ? null : now))} bottomOffset={footer - insets.bottom} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.md, paddingHorizontal: Spacing.lg },
  note: { fontFamily: Fonts.sans, fontSize: 15, lineHeight: 21, color: Colors.textMuted, textAlign: 'center' },
  picture: { flex: 1, marginHorizontal: Spacing.md, borderRadius: 18, overflow: 'hidden', backgroundColor: Colors.bgCard },
  cheers: { position: 'absolute', left: 13, bottom: 13, right: 120, alignItems: 'flex-start' },
  footer: { paddingHorizontal: Spacing.md, paddingTop: Spacing.sm },
  sheetTitle: { fontFamily: Fonts.sansBold, fontSize: 16, color: Colors.text, textAlign: 'center' },
});
