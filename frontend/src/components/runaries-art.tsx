import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';

import { DRAWING_BACKGROUNDS } from '@/constants/drawing-backgrounds';
import { Colors } from '@/constants/theme';
import { apiBase } from '@/lib/account';
import { columnsFor, defaultBackgroundIndex, routePath, strokeOf, type RouteStyle } from '@/lib/drawing';
import type { Thumb } from '@/lib/runaries';

// FRD: docs/specs/frd/group-drawing.md §1 보관함 카드(작은 그림), §3 초대받은 화면(샘플 그림)

/** 글자 모양으로 달린 경로. 60×30 안에 그렸고 가운데가 (30, 15)다. */
const GLYPHS: Record<string, string> = {
  R: 'M22 25V5H31.5a5.6 5.6 0 0 1 0 11.2H22H29L38 25', U: 'M22 5V16.5a8 8 0 0 0 16 0V5', N: 'M22 25V5L38 25V5',
  A: 'M21 25L30 5L39 25L35.4 17H24.6', Y: 'M21 5L30 15.5V25V15.5L39 5', I: 'M30 5V25', V: 'M21 5L30 25L39 5',
  T: 'M21 5H39H30V25', E: 'M38 5H23V15H35H23V25H38',
};
type Sample = { word: string; background: number; neon: boolean };
/** 카드와 작은 그림에 쓰는 R, U, N */
export const RUN_SAMPLE: Sample[] = [
  { word: 'R', background: 5, neon: false }, { word: 'U', background: 1, neon: true }, { word: 'N', background: 2, neon: false },
];
/** 초대받은 화면에 크게 쓰는 두 줄 */
export const INVITE_SAMPLE: Sample[] = [
  { word: 'RUNARY', background: 3, neon: true }, { word: 'INVITE', background: 5, neon: false },
];

type Size = { width: number; height: number };

function LetterRow({ word, background, neon, width, height }: Sample & Size) {
  const ratio = width / height;
  const advances = [...word].map((c) => (c === 'I' ? 14 : 23));
  const total = advances.reduce((a, b) => a + b, 0);
  const viewWidth = Math.max(total / 0.82, 30 * ratio / 0.62);
  const viewHeight = viewWidth / ratio;
  const lefts = advances.map((a, i) => (viewWidth - total) / 2 + advances.slice(0, i).reduce((x, y) => x + y, 0) + a / 2 - 30);
  return (
    <>
      <Image source={DRAWING_BACKGROUNDS[background].image} style={[styles.fill, { opacity: 0.6 }]} contentFit="cover" />
      <Svg style={styles.fill} viewBox={`0 0 ${viewWidth} ${viewHeight}`} width={width} height={height}>
        {[...word].map((c, i) => (
          <G key={i} x={lefts[i]} y={viewHeight / 2 - 15} fill="none" strokeLinecap="round" strokeLinejoin="round">
            {neon && <Path d={GLYPHS[c]} stroke={Colors.accent} strokeOpacity={0.35} strokeWidth={5.4} />}
            {neon && <Path d={GLYPHS[c]} stroke={Colors.accent} strokeOpacity={0.7} strokeWidth={3.24} />}
            <Path d={GLYPHS[c]} stroke="#fff" strokeWidth={1.71} />
          </G>
        ))}
      </Svg>
    </>
  );
}

/** 글자 모양으로 달린 샘플 그림. gap이 크면 줄마다 따로 떨어진 카드로 보인다. */
export function SampleArt({ rows, width, height, gap = 1, radius = 12, dimmed, decorative }: Size & {
  rows: Sample[]; gap?: number; radius?: number; dimmed?: boolean;
  /** 옆의 글이 같은 뜻을 말할 때. 화면을 읽어 주는 기능이 건너뛴다 */
  decorative?: boolean;
}) {
  const rowHeight = (height - gap * (rows.length - 1)) / rows.length;
  const apart = gap > 4;
  return (
    <View {...(decorative ? { accessible: false, accessibilityElementsHidden: true } : {
      accessible: true, accessibilityRole: 'image' as const, accessibilityLabel: `${rows.map((r) => r.word).join(' ')} 모양으로 달린 경로`,
    })}
      style={{ width, height, gap, borderRadius: apart ? 0 : radius, overflow: 'hidden', opacity: dimmed ? 0.45 : 1 }}>
      {rows.map((r) => (
        <View key={r.word} style={{ width, height: rowHeight, overflow: 'hidden', borderRadius: apart ? radius : 0, backgroundColor: Colors.bg }}>
          <LetterRow {...r} width={width} height={rowHeight} />
        </View>
      ))}
    </View>
  );
}

/** 올린 러닝을 쌓은 작은 그림. 여섯 개부터는 완성된 한 장처럼 두 줄로 놓는다. 아무도 안 올렸으면 R, U, N이다. */
export function ThumbStack({ thumbs, width, height, radius = 12, token }: Size & { thumbs: Thumb[]; radius?: number; token: string | null }) {
  if (thumbs.length === 0) return <SampleArt rows={RUN_SAMPLE} width={width} height={height} radius={radius} decorative />;
  const columns = columnsFor(thumbs.length);
  const rows = Math.ceil(thumbs.length / columns);
  const w = (width - (columns - 1)) / columns;
  const h = (height - (rows - 1)) / rows;
  return (
    <View accessible={false} style={{ width, height, borderRadius: radius, overflow: 'hidden', backgroundColor: Colors.bg, flexDirection: 'row', flexWrap: 'wrap', gap: 1 }}>
      {thumbs.map((t) => <ThumbCell key={t.slot} thumb={t} width={w} height={h} token={token} />)}
    </View>
  );
}

function ThumbCell({ thumb, width, height, token }: Size & { thumb: Thumb; token: string | null }) {
  const index = defaultBackgroundIndex(thumb.background);
  const photo = index < 0 && thumb.photoUrl && apiBase && token
    ? { uri: `${apiBase}${thumb.photoUrl}`, headers: { Authorization: `Bearer ${token}` } } : null;
  return (
    <View style={{ width, height, overflow: 'hidden', backgroundColor: Colors.bgCard }}>
      {index >= 0 && <Image source={DRAWING_BACKGROUNDS[index].image} style={[styles.fill, styles.dim]} contentFit="cover" />}
      {photo && (
        <Image source={photo} style={[styles.fill, styles.dim]} contentFit="cover"
          contentPosition={{ left: `${(thumb.cropX ?? 0.5) * 100}%`, top: `${(thumb.cropY ?? 0.5) * 100}%` }} />
      )}
      <Svg style={styles.fill} width={width} height={height}>
        <RouteStroke d={routePath(thumb.points, width, height, 0.18)} width={Math.max(0.9, Math.min(width, height) / 26)}
          routeStyle={strokeOf(thumb.routeStyle)} />
      </Svg>
    </View>
  );
}

/** 작은 그림의 경로선. 프리셋을 그대로 그리기에는 작아 선 두 가지로 줄인다. */
function RouteStroke({ d, width, routeStyle }: { d: string; width: number; routeStyle: RouteStyle }) {
  const round = { fill: 'none' as const, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  switch (routeStyle) {
    case 'neon':
      return (
        <>
          <Path d={d} stroke="#FF5A2B" strokeOpacity={0.22} strokeWidth={width * 5} {...round} />
          <Path d={d} stroke="#FF5A2B" strokeOpacity={0.5} strokeWidth={width * 2.6} {...round} />
          <Path d={d} stroke="#fff" strokeWidth={width} {...round} />
        </>
      );
    default:
      return <Path d={d} stroke="#fff" strokeWidth={width} {...round} />;
  }
}

const styles = StyleSheet.create({
  fill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
  dim: { opacity: 0.75 },
});
