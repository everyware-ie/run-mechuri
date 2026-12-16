import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DrawingBoardRow } from '@/components/drawing-board-row';
import { ScreenHeader } from '@/components/screen-header';
import { Colors, Fonts, Spacing } from '@/constants/theme';
import { currentBoards, errorText, sortBoards, type BoardView } from '@/lib/drawing';

// FRD: docs/specs/frd/group-drawing.md §1 진입 (전체 보기)
// 보관함 카드에는 판 2개만 보이고, 이번 주 판 전체는 여기서 세로 목록으로 본다.
// 지난 주 판과 `같은 멤버로 다시 만들기`는 서버에 지난 판을 주는 길이 없어 후속이다.

export default function DrawingListScreen() {
  const [boards, setBoards] = useState<BoardView[] | null>(null);
  const [error, setError] = useState('');

  useFocusEffect(useCallback(() => {
    let alive = true;
    currentBoards().then((b) => { if (alive) { setBoards(sortBoards(b)); setError(''); } })
      .catch((e) => { if (alive) setError(errorText(e)); });
    return () => { alive = false; };
  }, []));

  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader title="함께 그리기" />
      {boards ? (
        <ScrollView contentContainerStyle={styles.body}>
          <Text style={styles.note}>내 칸을 아직 안 올린 함께 그리기가 위에, 그다음은 마감이 가까운 순서예요.</Text>
          <Text style={styles.section}>이번 주 ({boards.length})</Text>
          {boards.length === 0
            ? <Text style={styles.note}>이번 주에 참여한 함께 그리기가 없어요</Text>
            : boards.map((b) => <DrawingBoardRow key={b.id} board={b} />)}
        </ScrollView>
      ) : (
        <View style={styles.center}>
          {error ? <Text style={styles.note}>{error}</Text> : <ActivityIndicator color={Colors.text} />}
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.bg },
  body: { paddingHorizontal: Spacing.md, paddingBottom: Spacing.lg, gap: 8 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  note: { fontFamily: Fonts.sans, fontSize: 12, lineHeight: 18, color: Colors.textMuted },
  section: { fontFamily: Fonts.sansBold, fontSize: 13, color: Colors.textMuted, marginTop: 8 },
});
