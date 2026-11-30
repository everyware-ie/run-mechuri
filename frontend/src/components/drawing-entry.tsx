import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import { accountEnabled, isLoggedIn } from '@/lib/account';
import { currentBoards, layoutName, type BoardView } from '@/lib/drawing';

// FRD: docs/specs/frd/group-drawing.md §1 진입
// 서버 주소가 없는 빌드와 로그인하지 않은 상태에서는 아무것도 그리지 않는다.
// "같은 멤버로 다시 만들기"는 후속이라 넣지 않았다.

export function DrawingEntry() {
  const [boards, setBoards] = useState<BoardView[]>([]);
  const enabled = accountEnabled && isLoggedIn();

  useFocusEffect(useCallback(() => {
    if (!enabled) return;
    let alive = true;
    // 목록을 못 불러와도 만들기 버튼은 그대로 쓸 수 있다
    currentBoards().then((b) => { if (alive) setBoards(b); }).catch(() => {});
    return () => { alive = false; };
  }, [enabled]));

  if (!enabled) return null;
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Text style={styles.title}>함께 그리기</Text>
        <Pressable onPress={() => router.push('/drawing/new')} accessibilityRole="button" style={styles.create}>
          <Text style={styles.createText}>새로 만들기</Text>
        </Pressable>
      </View>
      {boards.length === 0 ? (
        <Text style={styles.sub}>이번 주 4칸을 친구들과 나눠 채워 영상 한 편으로 만들어요</Text>
      ) : boards.map((b) => (
        <Pressable key={b.id} onPress={() => router.push(`/drawing/${b.id}`)} accessibilityRole="button" style={styles.row}>
          <Text style={styles.rowTitle}>이번 주 · {layoutName(b.layout)}</Text>
          <Text style={styles.rowMeta}>{b.closed ? '마감' : `${b.filled} / 4칸`}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: Radius.card, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.bgCard, padding: Spacing.md, gap: Spacing.sm },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontFamily: Fonts.sansBold, fontSize: 16, color: Colors.text },
  create: { height: 34, paddingHorizontal: 14, borderRadius: Radius.chip, backgroundColor: Colors.accent, alignItems: 'center', justifyContent: 'center' },
  createText: { fontFamily: Fonts.sansBold, fontSize: 13, color: Colors.accentText },
  sub: { fontFamily: Fonts.sans, fontSize: 12, color: Colors.textMuted, lineHeight: 18 },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8 },
  rowTitle: { fontFamily: Fonts.sans, fontSize: 14, color: Colors.text },
  rowMeta: { fontFamily: Fonts.sans, fontSize: 13, color: Colors.textMuted },
});
