import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { Colors, Fonts } from '@/constants/theme';
import { apiBase } from '@/lib/account';
import {
  DEFAULT_STAT, DIVIDER, FRAME, cardRects, cellRects, pathEnds, presetOf, routePath, statTexts, strokeOf,
  type BoardView, type CellRecord, type CellView, type RouteStyle,
} from '@/lib/drawing';
import { CellBackground } from './cell-background';
import { CellFace } from './cell-face';

// FRD: docs/specs/frd/group-drawing.md §4 모인 화면, §9 이미지와 영상 만들기

/** 칸 사이를 앱 화면에서는 띄우고(카드), 영상에서는 가는 선으로 둔다(FRD §9). */
const CARD_GAP = 24;
const CARD_RADIUS = 18;

/** 이름 옆 뛰는 사람 아이콘. Google Material Icons `directions_run`(Apache 2.0). */
const RUNNER_ICON = 'M13.49 5.48c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm-3.6 13.9l1-4.4 2.1 2v6h2v-7.5l-2.1-2 .6-3c1.3 1.5 3.3 2.5 5.5 2.5v-2c-1.9 0-3.5-1-4.3-2.4l-1-1.6c-.4-.6-1-1-1.7-1-.3 0-.5.1-.8.1l-5.2 2.2v4.7h2v-3.4l1.8-.7-1.6 8.1-4.9-1-.4 2 7 1.4z';

type Props = {
  /** 판 화면에 그릴 칸 수: 채운 칸 + 새로 채울 빈 칸 하나(최대 10). 이미지·영상은 채운 칸 수로 배치한다 */
  slots: number;
  cells: CellView[];
  /** 화면에 그릴 틀의 너비(dp). 높이는 9:16이다. */
  width: number;
  token: string | null;
  onCell?: (slot: number, cell: CellView | undefined) => void;
  /** 0~1이면 경로를 그 만큼만 그린다(영상 미리보기). 생략하면 전체. */
  progress?: number;
  /** 칸마다 다른 진행(차례로 그리기). 채워진 칸의 순서(0부터)를 받아 0~1을 돌려준다. 있으면 progress보다 먼저 쓴다. */
  cellProgressOf?: (order: number) => number;
  /** 칸을 둥근 카드로 띄워 그린다(판 화면). 생략하면 영상처럼 가는 선으로 나눈다. */
  card?: boolean;
  /** 칸의 배경 이미지가 하나 뜰 때마다 부른다. 이미지로 찍기 전에 다 떴는지 세는 데 쓴다. */
  onImageLoad?: () => void;
};

/** 판 전체. 판 화면은 칸을 한 줄로 쌓고, 이미지와 영상 미리보기는 칸 수에 맞는 9:16 배치로 놓는다. */
export function DrawingBoard({ slots, cells, width, token, onCell, progress, card, onImageLoad, cellProgressOf }: Props) {
  const scale = width / FRAME.width;
  // 이미지와 영상에는 채운 칸만 순서대로 들어간다(숨긴 칸 제외). 판 화면(card)은 채운 칸 아래에 새로 채울 빈 칸 하나가 붙는다
  const shown = cells.filter((c) => !!c.record && !c.hidden).sort((a, b) => a.slot - b.slot);
  const rects = card ? cardRects(slots, CARD_GAP) : cellRects(Math.max(1, shown.length), FRAME, DIVIDER);
  const last = rects[rects.length - 1];
  const height = (card ? last.y + last.height : FRAME.height) * scale;
  const items: { slot: number; cell: CellView | undefined }[] = card
    ? rects.map((_, slot) => ({ slot, cell: cells.find((c) => c.slot === slot) }))
    : shown.map((cell) => ({ slot: cell.slot, cell }));
  return (
    <View style={{ width, height, backgroundColor: card ? 'transparent' : Colors.bgCard }}>
      {items.map(({ slot, cell }, order) => {
        const r = rects[order];
        return (
          <Pressable key={slot} disabled={!onCell} onPress={() => onCell?.(slot, cell)}
            accessibilityRole="button"
            accessibilityLabel={cell ? (cell.hidden ? '숨긴 칸' : `${cell.name} 칸`) : '새로 채울 칸'}
            style={{
              position: 'absolute', left: r.x * scale, top: r.y * scale, width: r.width * scale, height: r.height * scale,
              overflow: 'hidden', borderRadius: card ? CARD_RADIUS : 0,
            }}>
            <CellContent cell={cell} token={token} width={r.width * scale} height={r.height * scale}
              rect={r} onImageLoad={onImageLoad} cardLook={card}
              progress={cellProgressOf && !card ? cellProgressOf(order) : progress} />
          </Pressable>
        );
      })}
    </View>
  );
}

function CellContent({ cell, token, width, height, rect, progress, onImageLoad, cardLook }: {
  cell: CellView | undefined; token: string | null; progress?: number; onImageLoad?: () => void;
  /** 모인 화면의 칸이면 참. 아니면 이미지와 영상의 칸이다 */
  cardLook?: boolean;
  width: number; height: number; rect: { x: number; y: number; width: number; height: number };
}) {
  if (!cell) {
    return (
      <View style={[styles.fill, styles.empty]}>
        <View style={styles.plus}><Text style={styles.plusText}>+</Text></View>
        {height > 90 && <Text style={styles.emptyText}>비어 있어요</Text>}
      </View>
    );
  }
  if (cell.hidden || !cell.record) {
    return <View style={[styles.fill, styles.empty]}><Text style={styles.emptyText}>숨긴 칸</Text></View>;
  }
  const photo = cell.photoUrl && apiBase && token
    ? { uri: `${apiBase}${cell.photoUrl}`, headers: { Authorization: `Bearer ${token}` } } : null;
  const shared = {
    width, height, caption: cell.caption ?? '', record: cell.record,
    routeScale: cell.routeScale ?? DEFAULT_STAT.routeScale,
    showTime: cell.showTime ?? DEFAULT_STAT.showTime, showPace: cell.showPace ?? DEFAULT_STAT.showPace,
    background: <CellBackground background={cell.background} photo={photo} crop={{ x: cell.cropX ?? 0.5, y: cell.cropY ?? 0.5 }}
      rect={rect} width={width} onLoad={onImageLoad} />,
  };
  if (cardLook) return <CellFace {...shared} name={cell.mine ? '나' : cell.name ?? ''} mine={cell.mine} preset={presetOf(cell.routeStyle)} />;
  return <ExportFace {...shared} name={cell.name ?? ''} routeStyle={strokeOf(cell.routeStyle)} progress={progress} />;
}

type ExportFaceProps = {
  width: number;
  height: number;
  name: string;
  caption: string;
  routeScale: number;
  showTime: boolean;
  showPace: boolean;
  routeStyle: RouteStyle;
  record: CellRecord;
  background: ReactNode;
  progress?: number;
};

/**
 * 이미지와 영상 미리보기의 칸. 네이티브 합성(BoardClip.swift)과 같은 모양이다.
 * 네이티브가 프리셋과 새 배치를 그리게 되면 없애고 CellFace를 쓴다(FRD §9 이미지와 영상 만들기).
 */
function ExportFace({ width, height, name, caption, routeScale, showTime, showPace, routeStyle, record, background, progress }: ExportFaceProps) {
  const u = width / 24;
  const side = height * routeScale;
  // 전체 경로로 자리를 잡고, 진행 중이면 앞부분만 그린다(처음 그린 모양이 흔들리지 않게)
  const full = routePath(record.points, side, side);
  const partial = progress !== undefined && progress < 1;
  const path = partial ? partialPath(full, progress) : full;
  const ends = pathEnds(full);
  const t = statTexts(record, name, { showTime, showPace });
  const sub = [t.time, t.pace].filter(Boolean).join(' · ');
  const textShadow = { textShadowColor: 'rgba(0,0,0,0.55)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 6 };
  const lineWidth = Math.max(2, width / 90);

  return (
    <View style={[styles.fill, styles.clip]}>
      {background}
      <View style={[styles.fill, { backgroundColor: 'rgba(11,13,16,0.30)' }]} />
      <View pointerEvents="none" style={{ position: 'absolute', left: (width - side) / 2, top: (height - side) / 2, width: side, height: side }}>
        <Svg width={side} height={side}>
          <RouteStroke d={path} width={lineWidth} routeStyle={routeStyle} />
          {ends && <Circle cx={ends.start.x} cy={ends.start.y} r={lineWidth * 1.6} fill="#fff" />}
          {ends && !partial && <Flag x={ends.end.x} y={ends.end.y} size={lineWidth * 5} />}
        </Svg>
      </View>

      <View style={[styles.caption, { left: width * 0.1, right: width * 0.1 }]} pointerEvents="none">
        {!!caption && (
          // 한 줄 글은 경로선과 겹쳐도 읽히도록 어두운 막 위에 둔다
          <View style={[styles.captionPill, { borderRadius: u * 0.7, paddingHorizontal: u * 0.8, paddingVertical: u * 0.35 }]}>
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}
              style={[styles.captionText, { fontSize: u * 1.2 }]}>{caption}</Text>
          </View>
        )}
      </View>

      <View style={[styles.head, { left: u * 0.8, top: u * 0.7 }]} pointerEvents="none">
        <View style={[styles.avatar, { width: u * 1.9, height: u * 1.9, borderRadius: u }]}>
          <Svg width={u * 1.2} height={u * 1.2} viewBox="0 0 24 24"><Path d={RUNNER_ICON} fill="#fff" /></Svg>
        </View>
        <Text numberOfLines={1} style={[styles.nameText, textShadow, { fontSize: u * 1.1, maxWidth: width * 0.5 }]}>{name}</Text>
      </View>

      <View style={[styles.stat, { right: u * 0.9, bottom: u * 0.7 }]} pointerEvents="none">
        {!!sub && <Text style={[styles.sub, textShadow, { fontSize: u * 0.9 }]}>{sub}</Text>}
        <Text style={[styles.distance, textShadow, { fontSize: u * 1.9 }]}>
          {(record.distanceMeters / 1000).toFixed(2)}<Text style={{ fontSize: u * 0.95 }}>km</Text>
        </Text>
      </View>
    </View>
  );
}

/** 경로선 하나. 보관함의 작은 그림과 이미지, 영상 미리보기에 쓴다. 네이티브 영상(BoardClip.swift)이 같은 모양으로 그린다. */
export function RouteStroke({ d, width, routeStyle }: { d: string; width: number; routeStyle: RouteStyle }) {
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

/** 도착 깃발. 점 (x, y)에서 위로 선 깃대를 세우고 체크무늬 깃발을 단다. */
function Flag({ x, y, size }: { x: number; y: number; size: number }) {
  const c = size / 4;
  return (
    <>
      <Path d={`M${x} ${y} L${x} ${y - size}`} stroke="#fff" strokeWidth={c * 0.5} strokeLinecap="round" />
      <Rect x={x} y={y - size} width={c * 4} height={c * 2} fill="#fff" />
      <Rect x={x} y={y - size} width={c} height={c} fill="#111" />
      <Rect x={x + c * 2} y={y - size} width={c} height={c} fill="#111" />
      <Rect x={x + c} y={y - size + c} width={c} height={c} fill="#111" />
      <Rect x={x + c * 3} y={y - size + c} width={c} height={c} fill="#111" />
    </>
  );
}

/** "M x y L x y ..." 경로의 앞쪽 비율만 남긴다. */
export function partialPath(path: string, progress: number): string {
  const parts = path.split(' L');
  const keep = Math.max(2, Math.ceil(parts.length * Math.max(0, progress)));
  return parts.length < 2 ? path : parts.slice(0, keep).join(' L');
}

/** 칸 수 요약(채운 칸 / 보이는 칸). */
export const filledText = (board: BoardView) => `${board.filled}칸 채움`;

const styles = StyleSheet.create({
  fill: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  clip: { overflow: 'hidden' },
  empty: { backgroundColor: Colors.bgCard, alignItems: 'center', justifyContent: 'center', gap: 6 },
  plus: {
    width: 44, height: 44, borderRadius: 22, borderWidth: 1.5, borderColor: Colors.borderStrong,
    alignItems: 'center', justifyContent: 'center',
  },
  plusText: { color: Colors.text, fontSize: 24, fontFamily: Fonts.sans, marginTop: -2 },
  emptyText: { color: Colors.textMuted, fontFamily: Fonts.sans, fontSize: 12 },
  caption: { position: 'absolute', top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  captionPill: { alignSelf: 'center', maxWidth: '100%', backgroundColor: 'rgba(11,13,16,0.62)' },
  captionText: { color: '#fff', fontFamily: Fonts.sansBold, textAlign: 'center', alignSelf: 'stretch', padding: 0 },
  head: { position: 'absolute', flexDirection: 'row', alignItems: 'center', gap: 6 },
  avatar: { backgroundColor: Colors.accent, alignItems: 'center', justifyContent: 'center' },
  nameText: { color: '#fff', fontFamily: Fonts.sansBold, padding: 0 },
  stat: { position: 'absolute', alignItems: 'flex-end' },
  sub: { color: '#fff', fontFamily: Fonts.sansBold, opacity: 0.92 },
  distance: { color: '#fff', fontFamily: Fonts.sansBold },
});
