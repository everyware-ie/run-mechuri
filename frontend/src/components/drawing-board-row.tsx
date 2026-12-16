import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors, Fonts } from '@/constants/theme';
import {
  boardAction, boardDots, boardSummary, boardTitle, nextSlot, remainingText, type BoardView,
} from '@/lib/drawing';

// FRD: docs/specs/frd/group-drawing.md §1 진입
// 보관함 카드와 전체 보기 화면이 함께 쓰는 판 한 줄. 같은 행이 상태에 따라 버튼과 글이 달라진다.

const DONE = '#7DDBA0';

export function DrawingBoardRow({ board }: { board: BoardView }) {
  const summary = boardSummary(board);
  const action = boardAction(board);
  const open = () => router.push(`/drawing/${board.id}`);
  return (
    <View style={styles.row}>
      <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={`${boardTitle(board)}, ${remainingText(board.closesAt)}`}
        style={styles.pressArea}>
        <View style={styles.top}>
          <Text numberOfLines={1} style={styles.names}>{boardTitle(board)}</Text>
          <Text style={styles.left}>{remainingText(board.closesAt)}</Text>
          <Text style={styles.chev}>›</Text>
        </View>
        <View style={styles.bottom}>
          <View style={styles.dots}>
            {boardDots(board).map((kind, i) => (
              <View key={i} style={[styles.dot, kind === 'mine' && styles.dotMine, kind === 'add' && styles.dotAdd]} />
            ))}
          </View>
          <Text style={styles.meta}>
            <Text style={styles.metaStrong}>{summary.count}</Text>
            {summary.mine === 'todo' ? ' · 내 칸 아직' : null}
            {summary.mine === 'done' ? <Text style={{ color: DONE }}> · 내 칸 올림 ✓</Text> : null}
          </Text>
        </View>
      </Pressable>
      {action === 'fill' && (
        <Pressable accessibilityRole="button" style={styles.cta}
          onPress={() => router.push({ pathname: '/drawing/pick', params: { id: board.id, slot: String(nextSlot(board)) } })}>
          <Text style={styles.ctaText}>내 칸 채우기</Text>
        </Pressable>
      )}
      {action === 'make' && (
        <Pressable accessibilityRole="button" style={styles.ghost}
          onPress={() => router.push({ pathname: '/drawing/result', params: { id: board.id } })}>
          <Text style={styles.ghostText}>이미지·영상 만들기</Text>
        </Pressable>
      )}
    </View>
  );
}

/** 목록을 불러오는 동안 한 줄 자리를 잡아 두는 빈 모양(FRD §1). 내용이 없다는 안내와 헷갈리지 않게 글자는 넣지 않는다. */
export function DrawingBoardRowPlaceholder() {
  return (
    <View style={styles.row} accessibilityLabel="불러오는 중">
      <View style={styles.top}>
        <View style={[styles.bar, { width: '45%' }]} />
        <View style={{ flex: 1 }} />
        <View style={[styles.bar, { width: 70 }]} />
      </View>
      <View style={styles.bottom}>
        <View style={[styles.bar, { width: 90, height: 14 }]} />
        <View style={[styles.bar, { width: 110 }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { borderRadius: 16, backgroundColor: '#111519', padding: 12, gap: 9 },
  bar: { height: 12, borderRadius: 6, backgroundColor: 'rgba(237,241,245,0.08)' },
  pressArea: { gap: 9 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  names: { flex: 1, fontFamily: Fonts.sansBold, fontSize: 14, color: Colors.text },
  left: { fontFamily: Fonts.sans, fontSize: 12, color: Colors.textMuted },
  chev: { fontFamily: Fonts.sans, fontSize: 16, color: Colors.textMuted },
  bottom: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  dots: { flexDirection: 'row', gap: 4 },
  dot: { width: 14, height: 14, borderRadius: 4, backgroundColor: 'rgba(237,241,245,0.82)' },
  dotMine: { backgroundColor: Colors.accent },
  dotAdd: { backgroundColor: 'transparent', borderWidth: 1.5, borderStyle: 'dashed', borderColor: 'rgba(237,241,245,0.38)' },
  meta: { flex: 1, fontFamily: Fonts.sans, fontSize: 12, color: Colors.textMuted },
  metaStrong: { fontFamily: Fonts.sansBold, color: Colors.text },
  cta: { alignSelf: 'flex-start', height: 30, paddingHorizontal: 14, borderRadius: 15, backgroundColor: Colors.accent, justifyContent: 'center' },
  ctaText: { fontFamily: Fonts.sansBold, fontSize: 12, color: Colors.accentText },
  ghost: { alignSelf: 'flex-start', height: 30, paddingHorizontal: 14, borderRadius: 15, borderWidth: 1, borderColor: Colors.borderStrong, justifyContent: 'center' },
  ghostText: { fontFamily: Fonts.sansBold, fontSize: 12, color: Colors.text },
});
