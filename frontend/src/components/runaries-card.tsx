import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors, Fonts, Radius } from '@/constants/theme';
import { INTRO, boardName, cardText, isMyTurn, periodText, type BoardSummary } from '@/lib/runaries';
import { RUN_SAMPLE, SampleArt, ThumbStack } from './runaries-art';
import { BigButton } from './sheet';

// FRD: docs/specs/frd/group-drawing.md §1 진입 (보관함 카드, 불러오는 동안)
// 진행 중인 것만 보인다. 끝난 것은 아래 목록에 놓인다.

const VISIBLE = 3;

type Props = {
  /** 진행 중인 것. null이면 아직 모른다 */
  boards: BoardSummary[] | null;
  /** 지난 것까지 통틀어 하나라도 있는지. 없으면 소개를 보인다 */
  hasAny: boolean;
  today: string;
  token: string | null;
  slow: boolean;
  error: string;
  onRetry: () => void;
  onNew: () => void;
  onPaste: () => void;
  onOpen: (id: string) => void;
  onUpload: (id: string) => void;
};

export function RunariesCard({ boards, hasAny, today, token, slow, error, onRetry, onNew, onPaste, onOpen, onUpload }: Props) {
  const [expanded, setExpanded] = useState(false);

  if (boards && !hasAny && !error) {
    return (
      <View style={[styles.card, { padding: 18, gap: 14 }]}>
        <View style={styles.intro}>
          <SampleArt rows={RUN_SAMPLE} width={84} height={132} />
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={styles.title}>러너리즈</Text>
            <Text lineBreakStrategyIOS="hangul-word" style={styles.introText}>{INTRO}</Text>
          </View>
        </View>
        <View style={{ gap: 10 }}>
          <BigButton title="새로 시작" onPress={onNew} />
          <BigButton title="복사한 초대 붙여 넣기" tone="gray" onPress={onPaste} />
        </View>
      </View>
    );
  }

  const list = boards ?? [];
  const compact = list.length > 1;
  const shown = expanded ? list : list.slice(0, VISIBLE);
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Text style={styles.title}>러너리즈</Text>
        <Pressable onPress={onNew} accessibilityRole="button" accessibilityLabel="새로 시작" hitSlop={8} style={styles.newChip}>
          <Text style={styles.newText}>+ 새로 시작</Text>
        </Pressable>
      </View>

      {!boards && !error && <View style={styles.blank} accessibilityLabel="러너리즈 불러오는 중"><View style={styles.blankThumb} /><View style={styles.blankLine} /></View>}
      {!compact && list.map((b) => (
        <View key={b.id} style={{ gap: 12 }}>
          <Pressable onPress={() => onOpen(b.id)} accessibilityRole="button" style={styles.one}>
            <ThumbStack thumbs={b.thumbs} width={58} height={88} token={token} />
            <View style={{ flex: 1, gap: 3 }}>
              <Text numberOfLines={1} style={styles.name}>{boardName(b, today)}</Text>
              <Text style={styles.sub}>{cardText(b, today)}</Text>
              <Text style={styles.sub}>{periodText(b)}</Text>
            </View>
            {b.newCheers ? <Text style={[styles.badge, styles.cheer]}>새 응원 {b.newCheers}</Text> : <Text style={styles.badge}>진행 중</Text>}
          </Pressable>
          {isMyTurn(b, today) && <BigButton title="내 러닝 올리기" onPress={() => onUpload(b.id)} />}
        </View>
      ))}
      {compact && (
        <View>
          {shown.map((b, i) => (
            <View key={b.id} style={[styles.row, i > 0 && styles.line]}>
              <Pressable onPress={() => onOpen(b.id)} accessibilityRole="button" style={styles.rowMain}>
                <ThumbStack thumbs={b.thumbs} width={38} height={52} radius={9} token={token} />
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={styles.rowName}>{boardName(b, today)}</Text>
                  <Text numberOfLines={1} style={styles.rowSub}>{cardText(b, today, true)}</Text>
                </View>
              </Pressable>
              {isMyTurn(b, today) ? (
                <Pressable onPress={() => onUpload(b.id)} accessibilityRole="button" hitSlop={8}
                  accessibilityLabel={`${boardName(b, today)}에 내 러닝 올리기`} style={styles.upload}>
                  <Text style={styles.uploadText}>올리기</Text>
                </Pressable>
              ) : b.newCheers ? <Text style={[styles.badge, styles.cheer, { alignSelf: 'center' }]}>새 응원 {b.newCheers}</Text>
                : <Text style={styles.chevron} accessible={false}>›</Text>}
            </View>
          ))}
          {list.length > VISIBLE && (
            <Pressable onPress={() => setExpanded((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded }}
              accessibilityLabel={expanded ? '접기' : `${list.length - VISIBLE}개 더 보기`} style={[styles.more, styles.line]}>
              <Text style={styles.moreText}>{expanded ? '접기' : `${list.length - VISIBLE}개 더 보기`}</Text>
              <SymbolView name={expanded ? 'chevron.up' : 'chevron.down'} size={10} weight="bold" tintColor={Colors.textMuted} />
            </Pressable>
          )}
        </View>
      )}

      {!!error && (
        <View style={styles.notice} accessibilityRole="alert">
          <Text style={[styles.sub, { flex: 1 }]}>{boards ? '최신 내용을 불러오지 못했어요' : error}</Text>
          <Pressable onPress={onRetry} accessibilityRole="button" hitSlop={10}><Text style={styles.retry}>다시 시도</Text></Pressable>
        </View>
      )}
      {!error && slow && <Text style={styles.sub}>불러오는 중</Text>}
      <Pressable onPress={onPaste} accessibilityRole="button" accessibilityLabel="복사한 초대 붙여 넣기" style={styles.paste}>
        <Text style={styles.sub}>복사한 초대 붙여 넣기 ›</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: Colors.bgCard, borderRadius: Radius.card, paddingVertical: 14, paddingHorizontal: 18, gap: 12 },
  intro: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  introText: { fontFamily: Fonts.sans, fontSize: 14.5, lineHeight: 21, color: Colors.textMuted },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontFamily: Fonts.sansBold, fontSize: 19, color: Colors.text },
  newChip: { height: 34, borderRadius: 17, paddingHorizontal: 13, justifyContent: 'center', backgroundColor: 'rgba(237,241,245,0.09)' },
  newText: { fontFamily: Fonts.sansBold, fontSize: 13.5, color: Colors.text },
  one: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  name: { fontFamily: Fonts.sansBold, fontSize: 17, color: Colors.text },
  sub: { fontFamily: Fonts.sans, fontSize: 13, lineHeight: 19, color: Colors.textMuted },
  badge: {
    alignSelf: 'flex-start', overflow: 'hidden', borderRadius: 13, paddingHorizontal: 10, paddingVertical: 5,
    backgroundColor: 'rgba(237,241,245,0.09)', fontFamily: Fonts.sansBold, fontSize: 12, color: Colors.text,
  },
  cheer: { backgroundColor: 'rgba(255,90,43,0.18)', color: '#FF8A65' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9 },
  line: { borderTopWidth: 1, borderTopColor: Colors.border },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowName: { fontFamily: Fonts.sansBold, fontSize: 15.5, lineHeight: 21, color: Colors.text },
  rowSub: { fontFamily: Fonts.sans, fontSize: 12.5, lineHeight: 18, color: Colors.textMuted },
  upload: { height: 34, borderRadius: 17, paddingHorizontal: 14, justifyContent: 'center', backgroundColor: Colors.accent },
  uploadText: { fontFamily: Fonts.sansBold, fontSize: 13.5, color: Colors.accentText },
  chevron: { fontSize: 20, color: Colors.textMuted, paddingHorizontal: 4 },
  more: { minHeight: 40, flexDirection: 'row', gap: 5, alignItems: 'center', justifyContent: 'center' },
  moreText: { fontFamily: Fonts.sansBold, fontSize: 13.5, color: Colors.textMuted },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  retry: { fontFamily: Fonts.sansBold, fontSize: 13, color: Colors.accent },
  paste: { minHeight: 32, justifyContent: 'center' },
  blank: { flexDirection: 'row', alignItems: 'center', gap: 14, height: 88 },
  blankThumb: { width: 58, height: 88, borderRadius: 12, backgroundColor: 'rgba(237,241,245,0.06)' },
  blankLine: { flex: 1, height: 16, borderRadius: 8, marginRight: 60, backgroundColor: 'rgba(237,241,245,0.06)' },
});
