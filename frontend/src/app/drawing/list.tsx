import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DrawingBoardRow, DrawingBoardRowPlaceholder } from '@/components/drawing-board-row';
import { ScreenHeader } from '@/components/screen-header';
import { Colors, Fonts, Spacing } from '@/constants/theme';
import { useCurrentBoards } from '@/hooks/use-current-boards';
import { sortBoards } from '@/lib/drawing';

// FRD: docs/specs/frd/group-drawing.md §1 진입 (전체 보기)
// 보관함 카드에는 2개만 보이고, 이번 주 함께 그리기 전체는 여기서 세로 목록으로 본다.
// 전에 받은 목록이 있으면 먼저 보이고, 서버 응답이 오면 바꾼다(카드와 같은 useCurrentBoards).
// 지난 주 것과 `같은 멤버로 다시 만들기`는 서버에 지난 것을 주는 길이 없어 후속이다.

export default function DrawingListScreen() {
  const { boards, slow, error, reload } = useCurrentBoards();
  const sorted = boards ? sortBoards(boards) : null;

  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader title="함께 그리기" />
      <ScrollView contentContainerStyle={styles.body}>
        <Text style={styles.note}>내 칸을 아직 안 올린 함께 그리기가 위에, 그다음은 마감이 가까운 순서예요.</Text>
        {error ? (
          <Pressable onPress={reload} accessibilityRole="button">
            <Text style={styles.note}>{error} <Text style={styles.strong}>다시 시도</Text></Text>
          </Pressable>
        ) : slow ? <Text style={styles.note}>불러오는 중이에요</Text> : null}
        {sorted ? (
          <>
            <Text style={styles.section}>이번 주 ({sorted.length})</Text>
            {sorted.length === 0
              ? <Text style={styles.note}>이번 주에 참여한 함께 그리기가 없어요</Text>
              : sorted.map((b) => <DrawingBoardRow key={b.id} board={b} />)}
          </>
        ) : !error && (
          <View style={styles.placeholders}>
            <DrawingBoardRowPlaceholder />
            <DrawingBoardRowPlaceholder />
            <DrawingBoardRowPlaceholder />
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.bg },
  body: { paddingHorizontal: Spacing.md, paddingBottom: Spacing.lg, gap: 8 },
  placeholders: { gap: 8, marginTop: 8 },
  note: { fontFamily: Fonts.sans, fontSize: 12, lineHeight: 18, color: Colors.textMuted },
  strong: { fontFamily: Fonts.sansBold, color: Colors.text },
  section: { fontFamily: Fonts.sansBold, fontSize: 13, color: Colors.textMuted, marginTop: 8 },
});
