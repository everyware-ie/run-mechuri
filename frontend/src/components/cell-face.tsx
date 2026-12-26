import { useMemo, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Colors, Fonts } from '@/constants/theme';
import { CAPTION, CELL_BASE, captionLines, type CaptionLines } from '@/lib/cell-caption';
import { cellRoute, statTexts, type CellPreset, type CellRecord, type DrawingPoint } from '@/lib/drawing';
import { CellRoute } from './cell-route';

// FRD: docs/specs/frd/group-drawing.md §4 모인 화면 (채운 칸), §5 칸 채우기
// 경로는 가운데, 이름과 한 줄 글은 왼쪽 위, 거리는 오른쪽 아래. 자리와 크기는 칸 너비 358을 기준으로 비율대로 바뀐다.

const LEFT = CAPTION.left;
export const NAME = { top: 12, size: 17, line: 21 } as const;
/** 글자 그림자가 번지는 거리. 그림자는 글자 상자 밖에서 잘리므로 자리는 그대로 두고 상자만 이만큼 키운다 */
export const SHADE = 10;
const NO_POINTS: DrawingPoint[] = [];

/** 이 칸 크기에서 경로를 피해 나눈 한 줄 글. 움직이는 중에도 다 그려진 경로를 기준으로 한다. */
export function useCaptionLines({ caption, points = NO_POINTS, routeScale, width, height }: {
  caption: string; points?: DrawingPoint[]; routeScale: number; width: number; height: number;
}): CaptionLines {
  const baseHeight = height * CELL_BASE / width;
  const route = useMemo(() => cellRoute(points, CELL_BASE, baseHeight, routeScale), [points, baseHeight, routeScale]);
  return useMemo(() => captionLines(caption, route), [caption, route]);
}

type Props = {
  width: number;
  height: number;
  name: string;
  caption: string;
  record: CellRecord;
  preset: CellPreset;
  routeScale: number;
  showTime: boolean;
  showPace: boolean;
  background: ReactNode;
  /** 값이 커질 때마다 경로를 처음부터 한 번 그린다. 0이면 완성된 모습, null이면 아직 비워 둔다 */
  play?: number | null;
  /** 멈추지 않고 되풀이한다 */
  loop?: boolean;
  /** 보는 사람의 칸이면 주황 테두리를 두른다 */
  mine?: boolean;
  /** 이름과 한 줄 글을 직접 쓰는 화면에서 그 자리를 대신한다 */
  head?: ReactNode;
  /** 오른쪽 위에 얹는 것(받은 응원). 있으면 이름이 그 앞에서 끝난다 */
  corner?: ReactNode;
};

export function CellFace({ width, height, name, caption, record, preset, routeScale, showTime, showPace, background, play, loop, mine, head, corner }: Props) {
  const u = width / CELL_BASE;
  const lines = useCaptionLines({ caption, points: record.points, routeScale, width, height }).lines;
  const shadow = { textShadowRadius: 6 * u, padding: SHADE * u, margin: -SHADE * u };
  const { time, pace } = statTexts(record, name, { showTime, showPace });
  const sub = [time, pace].filter(Boolean).join(' · ');
  return (
    <View style={[styles.fill, styles.clip]}>
      {background}
      <View style={[styles.fill, styles.dim]} />
      <View style={styles.fill} pointerEvents="none">
        <CellRoute points={record.points} distanceMeters={record.distanceMeters} preset={preset}
          width={width} height={height} routeScale={routeScale} play={play} loop={loop} />
      </View>
      {head ?? (
        <View pointerEvents="none" style={styles.fill}>
          <Text allowFontScaling={false} numberOfLines={1} style={[styles.text, styles.name, shadow, { left: LEFT * u, top: NAME.top * u, right: (corner ? 196 : LEFT) * u, fontSize: NAME.size * u, lineHeight: NAME.line * u }]}>{name}</Text>
          {/* 줄은 이미 나눴다. 너비를 정하지 않아 여기서 다시 나뉘지 않는다 */}
          {lines.map((line, i) => (
            <Text key={i} allowFontScaling={false} numberOfLines={1} style={[styles.text, styles.caption, shadow, {
              left: LEFT * u, top: (CAPTION.top + i * CAPTION.line) * u, fontSize: CAPTION.size * u, lineHeight: CAPTION.line * u,
            }]}>{line}</Text>
          ))}
        </View>
      )}
      <View pointerEvents="none" style={[styles.stat, { right: LEFT * u, bottom: 9 * u }]}>
        {!!sub && <Text allowFontScaling={false} style={[styles.text, shadow, { fontSize: 13 * u, lineHeight: 17 * u }]}>{sub}</Text>}
        <Text allowFontScaling={false} style={[styles.text, shadow, { fontSize: 27 * u, lineHeight: 33 * u }]}>
          {(record.distanceMeters / 1000).toFixed(2)}<Text style={{ fontSize: 14 * u }}>km</Text>
        </Text>
      </View>
      {corner && <View pointerEvents="none" style={[styles.corner, { right: 12 * u, top: 10 * u }]}>{corner}</View>}
      {mine && <View pointerEvents="none" style={[styles.fill, styles.mine]} />}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
  clip: { overflow: 'hidden' },
  dim: { backgroundColor: 'rgba(11,13,16,0.34)' },
  text: {
    color: '#fff', fontFamily: Fonts.sansBold,
    textShadowColor: 'rgba(0,0,0,0.6)', textShadowOffset: { width: 0, height: 1 },
  },
  name: { position: 'absolute' },
  caption: { position: 'absolute', fontFamily: Fonts.sans },
  stat: { position: 'absolute', alignItems: 'flex-end' },
  corner: { position: 'absolute' },
  mine: { borderWidth: 3, borderColor: Colors.accent, borderRadius: 18 },
});
