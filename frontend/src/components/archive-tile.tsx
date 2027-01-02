import { SymbolView } from 'expo-symbols';
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors, FontSize, Fonts } from '@/constants/theme';
import { boardName, dayText, periodText, weekdayOf, type ArchiveItem } from '@/lib/runaries';
import { isSampleRun } from '@/lib/sample-run';
import { RouteThumbnail } from './route-thumbnail';
import { ThumbStack } from './runaries-art';

// FRD: docs/specs/frd/group-drawing.md §1 지난 러너리즈, home-and-library §2 결과물 목록
// 홈의 내 영상과 러너리즈 탭의 지난 러너리즈를 같은 크기의 칸으로 보인다. 고르는 동안에는 칸 전체가 고르기 버튼이다.

type Props = {
  item: ArchiveItem;
  width: number;
  token: string | null;
  today: string;
  /** null이면 고르는 중이 아니다 */
  picked: boolean | null;
  /** 막 끝났고 아직 열어 보지 않았다 */
  fresh: boolean;
  onPress: (item: ArchiveItem) => void;
  onMore?: (item: ArchiveItem) => void;
};
export const tileHeight = (width: number) => Math.round(width * 1.245);

export const ArchiveTile = memo(function ArchiveTile({ item, width, token, today, picked, fresh, onPress, onMore }: Props) {
  const height = tileHeight(width);
  const title = item.kind === 'video' ? `${(item.result.distanceMeters / 1000).toFixed(2)}km` : boardName(item.board, today);
  const sub = item.kind === 'video'
    ? `${isSampleRun(item.result.run) ? '샘플 기록 · ' : ''}${dayText(item.day)} ${'일월화수목금토'[weekdayOf(item.day)]}`
    : periodText(item.board);
  // 안 본 응원은 `완성` 자리에 보인다. 둘 다 한 번 열어 보면 사라진다
  const cheers = item.kind === 'board' ? item.board.newCheers ?? 0 : 0;
  const badge = cheers > 0 ? `새 응원 ${cheers}` : fresh ? '완성' : null;
  return (
    <View style={{ width }}>
      <Pressable onPress={() => onPress(item)} accessibilityRole={picked === null ? 'button' : 'checkbox'}
        accessibilityState={picked === null ? undefined : { checked: picked }}
        accessibilityLabel={`${item.kind === 'video' ? '내 영상' : '러너리즈'} ${title}, ${sub}${badge ? `, ${badge}` : ''}`}>
        <View style={[styles.thumb, { width, height }]}>
          {item.kind === 'video' ? (
            <RouteThumbnail points={item.result.track.coordinates} preset={item.result.preset} routeStyle={item.result.routeStyle}
              handDrawing={item.result.handDrawing} transform={item.result.transform} smoothOptions={item.result.smoothOptions}
              size={width} height={height} run={item.result.run} stampConfig={item.result.stampConfig}
              backgroundImagePath={item.result.backgroundImagePath} framing="content" />
          ) : <ThumbStack thumbs={item.board.thumbs} width={width} height={height} radius={0} token={token} />}
          {picked && <View style={styles.outline} pointerEvents="none" />}
          {picked !== null ? (
            <View style={[styles.check, picked && styles.checkOn]}>
              {picked && <SymbolView name="checkmark" size={13} weight="heavy" tintColor={Colors.accentText} />}
            </View>
          ) : badge && <Text style={styles.badge}>{badge}</Text>}
        </View>
      </Pressable>
      <View style={styles.meta}>
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={styles.title}>{title}</Text>
          <Text numberOfLines={1} style={styles.sub}>{sub}</Text>
        </View>
        {item.kind === 'board' && picked === null && (
          <Pressable onPress={() => onMore?.(item)} accessibilityRole="button" accessibilityLabel={`${title} 더 보기`} hitSlop={{ top: 6, bottom: 8, right: 6 }} style={styles.more}>
            <Text style={styles.moreText}>⋯</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  thumb: { borderRadius: 16, overflow: 'hidden', backgroundColor: Colors.bgCard },
  outline: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: 16, borderWidth: 3, borderColor: Colors.accent },
  check: {
    position: 'absolute', right: 9, top: 9, width: 27, height: 27, borderRadius: 14, borderWidth: 2, borderColor: '#fff',
    backgroundColor: 'rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'center',
  },
  checkOn: { backgroundColor: Colors.accent, borderColor: Colors.accent },
  badge: {
    position: 'absolute', right: 8, top: 8, overflow: 'hidden', borderRadius: 14, paddingHorizontal: 11, paddingVertical: 5,
    backgroundColor: Colors.text, fontFamily: Fonts.sansBold, fontSize: FontSize.note, color: Colors.accentText,
  },
  meta: { flexDirection: 'row', alignItems: 'flex-start', paddingTop: 8 },
  title: { fontFamily: Fonts.sansBold, fontSize: FontSize.name, lineHeight: 24, color: Colors.text },
  sub: { fontFamily: Fonts.sans, fontSize: FontSize.note, lineHeight: 20, color: Colors.textMuted },
  more: { width: 36, height: 32, alignItems: 'flex-end', justifyContent: 'center' },
  moreText: { fontSize: 18, lineHeight: 20, color: Colors.textMuted },
});
