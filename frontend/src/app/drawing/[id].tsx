import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, Share, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DrawingBoard } from '@/components/drawing-board';
import { ScreenHeader } from '@/components/screen-header';
import { BottomToast, type ToastContent } from '@/components/toast';
import { getSavedToken } from '@/lib/account';
import { loadCachedBoard, saveCachedBoard } from '@/lib/drawing-cache';
import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import {
  REPORT_REASONS, canInvite, nextSlot, canShare, errorText, getBoard, hideCell, myCell,
  removeCell, reportCell, type BoardView, type CellView,
} from '@/lib/drawing';
import { boardName, dayText, inviteMessage, koreaToday, leftText, notStarted, periodText } from '@/lib/runaries';
import { markSeen } from '@/lib/seen-boards';

// FRD: docs/specs/frd/group-drawing.md §4 판 화면, §7 칸 바꾸기와 빼기, §10 신고·숨기기·문의
// 문의 연락처는 팀 공용 메일이다. 공개 개인정보 처리방침의 문의 주소와 같다(FRD §10, 2026-12-15).
const CONTACT_URL = 'mailto:team.mechuri@gmail.com';

export default function DrawingBoardScreen() {
  const { id, copied } = useLocalSearchParams<{ id: string; copied?: string }>();
  const { width: screenWidth } = useWindowDimensions();
  const [board, setBoard] = useState<BoardView | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [today] = useState(() => koreaToday());
  // 만들면서 링크를 복사했으면 여기서 알린다
  const [toast, setToast] = useState<ToastContent | null>(copied ? { key: 1, title: '초대를 복사했어요' } : null);

  const load = useCallback(async () => {
    setError('');
    try {
      setToken(await getSavedToken());
      // 보관함에서 받아 둔 것이 있으면 먼저 보이고, 서버 응답이 오면 바꾼다(FRD §1 불러오는 동안)
      const cached = await loadCachedBoard(id);
      if (cached) setBoard((now) => now ?? cached);
      const fresh = await getBoard(id);
      setBoard(fresh);
      void saveCachedBoard(fresh);
      // 끝난 것을 한 번 열어 봤다. 보관함에서 `완성` 표시를 뗀다
      if (fresh.closed) void markSeen(id);
    } catch (e) {
      setError(errorText(e));
    }
  }, [id]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const fail = (e: unknown) => Alert.alert('처리하지 못했어요', errorText(e));

  if (!board) {
    return (
      <SafeAreaView style={styles.safe}>
        <ScreenHeader title="러너리즈" />
        <View style={styles.center}>
          {error ? (
            <>
              <Text style={styles.sub}>{error}</Text>
              <Pressable onPress={load} style={styles.secondary}><Text style={styles.secondaryText}>다시 시도</Text></Pressable>
            </>
          ) : <ActivityIndicator color={Colors.text} />}
        </View>
      </SafeAreaView>
    );
  }

  const mine = myCell(board);
  const canEdit = !board.closed;
  const waiting = notStarted(board, today);

  const openPick = (slot: number) => router.push({ pathname: '/drawing/pick', params: { id: board.id, slot: String(slot) } });
  const confirmRemove = (slot: number) =>
    Alert.alert('내 칸을 뺄까요?', '올린 기록과 사진이 이 함께 그리기에서 지워져요. 내 폰의 원래 기록은 그대로예요.', [
      { text: '돌아가기', style: 'cancel' },
      { text: '빼기', style: 'destructive', onPress: () => removeCell(board.id, slot).then(load, fail) },
    ]);

  const reportFlow = (slot: number) =>
    Alert.alert('신고 사유를 골라 주세요', undefined, [
      ...REPORT_REASONS.map((r) => ({
        text: r.label,
        onPress: () => reportCell(board.id, slot, r.id).then(() => Alert.alert('신고했어요', '운영팀에 전달돼요.'), fail),
      })),
      { text: '취소', style: 'cancel' as const },
    ]);

  const onCell = (slot: number, cell: CellView | undefined) => {
    if (!cell) {
      if (board.closed) return Alert.alert('끝난 러너리즈라 더 올릴 수 없어요');
      if (waiting) return Alert.alert(`${dayText(board.startDate)}부터 올릴 수 있어요`);
      if (mine) return Alert.alert('이미 내 칸이 있어요', '함께 그리기 하나에는 한 칸만 채울 수 있어요.');
      // 어느 빈 칸을 눌러도 가장 위의 빈 칸에 들어간다(FRD §5)
      return openPick(nextSlot(board));
    }
    if (cell.mine) {
      return Alert.alert('내 칸', undefined, [
        ...(canEdit ? [{ text: '기록 바꾸기', onPress: () => openPick(slot) }] : []),
        { text: '내 칸 빼기', style: 'destructive' as const, onPress: () => confirmRemove(slot) },
        { text: '닫기', style: 'cancel' as const },
      ]);
    }
    Alert.alert(cell.hidden ? '숨긴 칸' : `${cell.name}님의 칸`, undefined, [
      ...(cell.hidden ? [] : [{ text: '신고하기', onPress: () => reportFlow(slot) }]),
      ...(cell.hidden ? [] : [{
        text: '이 사람의 칸 숨기기', onPress: () => hideCell(board.id, slot).then(load, fail),
      }]),
      { text: '문의하기', onPress: () => void Linking.openURL(CONTACT_URL) },
      { text: '닫기', style: 'cancel' as const },
    ]);
  };

  const boardWidth = screenWidth - Spacing.md * 2;

  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader title="러너리즈" />
      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>{boardName(board, today)}</Text>
        <Text style={styles.sub}>{periodText(board)}</Text>
        <View style={styles.status}>
          <Text style={styles.statusText}>
            {waiting ? `${board.members}명 함께 · ${dayText(board.startDate)} 시작`
              : `${board.members}명 중 ${board.filled}명 올림${board.closed ? '' : ` · ${leftText(board.endDate, today)}`}`}
          </Text>
        </View>
        <View style={{ alignSelf: 'center' }}>
          <DrawingBoard slots={board.slots} cells={board.cells} width={boardWidth} token={token} boardId={board.id}
            onCell={onCell} card />
        </View>
        <Text style={styles.hint}>
          {board.closed ? '끝난 러너리즈라 더 올릴 수 없어요'
            : waiting ? `${dayText(board.startDate)}부터 올릴 수 있어요`
            : mine ? '끝나기 전까지 내 기록과 배경을 바꿀 수 있어요'
            : '빈 칸의 +를 눌러 내 러닝을 올려요'}
        </Text>
      </ScrollView>
      <View style={styles.footer}>
        {canInvite(board) && (
          <Pressable style={canShare(board) ? styles.secondary : styles.cta} accessibilityRole="button"
            onPress={() => void Share.share({ message: inviteMessage(board, today) })}>
            <Text style={canShare(board) ? styles.secondaryText : styles.ctaText}>초대 링크 보내기</Text>
          </Pressable>
        )}
        {canShare(board) && (
          <Pressable style={styles.cta} accessibilityRole="button"
            onPress={() => router.push({ pathname: '/drawing/result', params: { id: board.id } })}>
            <Text style={styles.ctaText}>이미지·영상 만들기</Text>
          </Pressable>
        )}
        {mine && board.closed && (
          <Pressable style={styles.secondary} onPress={() => confirmRemove(mine.slot)}>
            <Text style={styles.secondaryText}>내 칸 빼기</Text>
          </Pressable>
        )}
      </View>
      <BottomToast toast={toast} onHide={() => setToast(null)} bottomOffset={110} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.md },
  body: { paddingHorizontal: Spacing.md, paddingTop: Spacing.md, gap: Spacing.sm },
  title: { fontFamily: Fonts.sansBold, fontSize: 24, color: Colors.text },
  sub: { fontFamily: Fonts.sans, fontSize: 13, color: Colors.textMuted },
  status: { flexDirection: 'row', gap: Spacing.md, marginBottom: Spacing.sm },
  statusText: { fontFamily: Fonts.sans, fontSize: 12, color: Colors.textMuted },
  hint: { fontFamily: Fonts.sans, fontSize: 13, color: Colors.text, textAlign: 'center', marginTop: Spacing.sm },
  footer: { padding: Spacing.md, gap: Spacing.sm },
  cta: { height: 56, borderRadius: Radius.pill + 2, backgroundColor: Colors.accent, alignItems: 'center', justifyContent: 'center' },
  ctaText: { fontFamily: Fonts.sansBold, fontSize: 16, color: Colors.accentText },
  secondary: { height: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.md },
  secondaryText: { fontFamily: Fonts.sans, fontSize: 14, color: Colors.textMuted },
});
