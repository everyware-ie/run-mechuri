import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors, Fonts, Radius } from '@/constants/theme';
import { accountEnabled, getSavedToken } from '@/lib/account';
import { isInPeriod, myBoards } from '@/lib/drawing';
import { boardName, isMyTurn, koreaToday, leftText, sortOngoing, type BoardSummary } from '@/lib/runaries';
import { RUNARY_RECORD_PREFIX } from '@/lib/runary-records';
import { ThumbStack } from './runaries-art';

// FRD: docs/specs/frd/group-drawing.md §5 러닝을 마친 뒤
const MAX_SHOWN = 3;

/** 이 러닝을 올릴 수 있는 러너리즈: 진행 중이고, 내가 아직 안 올렸고, 러닝이 기간 안에 있는 것. 끝나는 날이 가까운 것부터 셋 */
export const uploadableBoards = (boards: BoardSummary[], startedAt: number, today: string) =>
  sortOngoing(boards.filter((b) => isMyTurn(b, today) && isInPeriod(new Date(startedAt * 1000).toISOString(), b))).slice(0, MAX_SHOWN);

/** 러닝 기록 화면에서 바로 올리기. 받지 못하면 아무것도 보이지 않는다. */
export function RunUploads({ recordID, startedAt }: { recordID: string; startedAt: number }) {
  const [state, setState] = useState<{ boards: BoardSummary[]; token: string; today: string } | null>(null);
  useFocusEffect(useCallback(() => {
    if (!accountEnabled) return;
    let alive = true;
    void (async () => {
      const token = await getSavedToken();
      if (!token) return;
      const today = koreaToday();
      const boards = uploadableBoards((await myBoards()).ongoing, startedAt, today);
      if (alive) setState({ boards, token, today });
    })().catch(() => { /* 러닝 기록을 보는 화면이라 오류를 알리지 않는다 */ });
    return () => { alive = false; };
  }, [startedAt]));
  if (!state || state.boards.length === 0) return null;
  return (
    <View style={styles.card}>
      {state.boards.map((b, i) => (
        <View key={b.id} style={[styles.row, i > 0 && styles.line]}>
          <ThumbStack thumbs={b.thumbs} width={38} height={52} radius={9} token={state.token} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text numberOfLines={1} style={styles.name}>{boardName(b, state.today)}</Text>
            <Text style={styles.sub}>내 차례예요 · {leftText(b.endDate, state.today)}</Text>
          </View>
          <Pressable accessibilityRole="button" hitSlop={8} accessibilityLabel={`${boardName(b, state.today)}에 이 러닝 올리기`} style={styles.upload}
            onPress={() => router.push({ pathname: '/drawing/pick', params: { id: b.id, run: RUNARY_RECORD_PREFIX + recordID } })}>
            <Text style={styles.uploadText}>올리기</Text>
          </Pressable>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: Radius.card, backgroundColor: Colors.bgCard, paddingHorizontal: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  line: { borderTopWidth: 1, borderTopColor: Colors.border },
  name: { fontFamily: Fonts.sansBold, fontSize: 15.5, color: Colors.text },
  sub: { fontFamily: Fonts.sans, fontSize: 13, color: Colors.textMuted },
  upload: { height: 34, borderRadius: 17, paddingHorizontal: 14, justifyContent: 'center', backgroundColor: Colors.accent },
  uploadText: { fontFamily: Fonts.sansBold, fontSize: 13.5, color: Colors.accentText },
});
