import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, Share, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DrawingBoard } from '@/components/drawing-board';
import { ScreenHeader } from '@/components/screen-header';
import { getSavedToken } from '@/lib/account';
import { loadCachedBoard, updateCachedBoard } from '@/lib/drawing-cache';
import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import {
  REPORT_REASONS, canInvite, nextSlot, canShare, errorText, getBoard, hideCell, inviteLink, myCell, remainingText,
  removeCell, reportCell, type BoardView, type CellView,
} from '@/lib/drawing';

// FRD: docs/specs/frd/group-drawing.md §4 판 화면, §7 칸 바꾸기와 빼기, §10 신고·숨기기·문의
// 문의 연락처는 팀 공용 메일이다. 공개 개인정보 처리방침의 문의 주소와 같다(FRD §10, 2026-12-15).
const CONTACT_URL = 'mailto:team.mechuri@gmail.com';

export default function DrawingBoardScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { width: screenWidth } = useWindowDimensions();
  const [board, setBoard] = useState<BoardView | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      setToken(await getSavedToken());
      // 보관함에서 받아 둔 것이 있으면 먼저 보이고, 서버 응답이 오면 바꾼다(FRD §1 불러오는 동안)
      const cached = await loadCachedBoard(id);
      if (cached) setBoard((now) => now ?? cached);
      const fresh = await getBoard(id);
      setBoard(fresh);
      void updateCachedBoard(fresh);
    } catch (e) {
      setError(errorText(e));
    }
  }, [id]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const fail = (e: unknown) => Alert.alert('처리하지 못했어요', errorText(e));

  if (!board) {
    return (
      <SafeAreaView style={styles.safe}>
        <ScreenHeader title="함께 그리기" />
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
      if (board.closed) return Alert.alert('마감됐어요', '마감돼서 더 올릴 수 없어요');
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
  const closeDate = new Date(board.closesAt);
  closeDate.setDate(closeDate.getDate() - 1);
  const period = `${board.weekStart.slice(5).replace('-', '.')} – ${String(closeDate.getMonth() + 1).padStart(2, '0')}.${String(closeDate.getDate()).padStart(2, '0')}`;

  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader title="함께 그리기" />
      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>이번 주 함께 그리기</Text>
        <Text style={styles.sub}>{period}</Text>
        <View style={styles.status}>
          <Text style={styles.statusText}>{board.closed ? `마감 · ${board.members}명 · ${board.filled}칸 채움` : `${board.members}명 참여 · ${board.filled}칸 채움`}</Text>
          {!board.closed && <Text style={styles.statusText}>{remainingText(board.closesAt)}</Text>}
        </View>
        <View style={{ alignSelf: 'center' }}>
          <DrawingBoard slots={board.slots} cells={board.cells} width={boardWidth} token={token} boardId={board.id}
            onCell={onCell} card />
        </View>
        <Text style={styles.hint}>
          {board.closed ? '마감돼서 더 올릴 수 없어요'
            : mine ? '마감 전까지 내 기록과 배경을 바꿀 수 있어요'
            : '빈 칸의 +를 눌러 이번 주 기록을 올려요'}
        </Text>
        <Text style={styles.retention}>올린 사진과 경로는 마감 후 30일이 지나면 서버에서 지워져요.</Text>
      </ScrollView>
      <View style={styles.footer}>
        {canInvite(board) && (
          <Pressable style={canShare(board) ? styles.secondary : styles.cta} accessibilityRole="button"
            onPress={() => void Share.share({ message: `Runary 함께 그리기에 참여해 주세요\n${inviteLink(board.id)}` })}>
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
  retention: { fontFamily: Fonts.sans, fontSize: 11, color: Colors.textMuted, textAlign: 'center' },
  footer: { padding: Spacing.md, gap: Spacing.sm },
  cta: { height: 56, borderRadius: Radius.pill + 2, backgroundColor: Colors.accent, alignItems: 'center', justifyContent: 'center' },
  ctaText: { fontFamily: Fonts.sansBold, fontSize: 16, color: Colors.accentText },
  secondary: { height: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.md },
  secondaryText: { fontFamily: Fonts.sans, fontSize: 14, color: Colors.textMuted },
});
