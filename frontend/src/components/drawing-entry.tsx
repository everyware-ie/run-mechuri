import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import { accountEnabled, isLoggedIn } from '@/lib/account';
import { DrawingBoardRow } from '@/components/drawing-board-row';
import { currentBoards, sortBoards, type BoardView } from '@/lib/drawing';

/** 카드에 보이는 판 수. 나머지는 전체 보기(FRD §1) */
const VISIBLE = 2;

// FRD: docs/specs/frd/group-drawing.md §1 진입
// 서버 주소가 없는 빌드와 로그인하지 않은 상태에서는 아무것도 그리지 않는다.
// "같은 멤버로 다시 만들기"는 후속이라 넣지 않았다. 카드에는 정렬한 판 2개까지만 보이고 나머지는 `전체 보기`로 보낸다.

/** 받은 초대 글을 붙여 넣어 참여하는 길(FRD §3). 메신저가 앱 전용 주소를 링크로 만들어 주지 않을 때도 쓸 수 있다. */
function JoinLink() {
  return (
    <Pressable onPress={() => router.push('/drawing/join')} accessibilityRole="button" style={styles.join}>
      <Text style={styles.joinText}>초대 링크가 있나요? <Text style={styles.joinStrong}>붙여 넣어 참여하기</Text></Text>
    </Pressable>
  );
}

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
  const sorted = sortBoards(boards);
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Text style={styles.title}>함께 그리기</Text>
        <Pressable onPress={() => router.push('/drawing/new')} accessibilityRole="button" style={styles.create}>
          <Text style={styles.createText}>새로 만들기</Text>
        </Pressable>
      </View>
      {boards.length === 0 ? (
        <>
          <Text style={styles.sub}>이번 주 칸을 친구들과 나눠 채워 한 장으로 만들어요</Text>
          <JoinLink />
        </>
      ) : (
        <>
          {sorted.slice(0, VISIBLE).map((b) => <DrawingBoardRow key={b.id} board={b} />)}
          <JoinLink />
          {sorted.length > VISIBLE && (
            <Pressable onPress={() => router.push('/drawing/list')} accessibilityRole="button" style={styles.more}>
              <Text style={styles.moreText}>전체 보기 ({sorted.length})</Text>
              <Text style={styles.moreChev}>›</Text>
            </Pressable>
          )}
        </>
      )}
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
  join: { paddingVertical: 6 },
  joinText: { fontFamily: Fonts.sans, fontSize: 12, color: Colors.textMuted },
  joinStrong: { fontFamily: Fonts.sansBold, color: Colors.text },
  more: { height: 44, marginHorizontal: -Spacing.md, marginBottom: -Spacing.md, borderTopWidth: 1, borderTopColor: Colors.border, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  moreText: { fontFamily: Fonts.sansBold, fontSize: 14, color: Colors.text },
  moreChev: { fontFamily: Fonts.sans, fontSize: 14, color: Colors.textMuted },
});
