import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { StatBar, StatBlock } from '@/components/drawing-stat';
import { Colors, Fonts } from '@/constants/theme';
import { DRAWING_BACKGROUNDS, drawingBackgroundSource } from '@/constants/drawing-backgrounds';
import { apiBase } from '@/lib/account';
import {
  DEFAULT_STAT, FRAME, cellRects, defaultBackgroundIndex, routePath, sizeScale, visibleRegion,
  type BoardView, type CellView, type Layout,
} from '@/lib/drawing';

// FRD: docs/specs/frd/group-drawing.md §4 판 화면, §6 칸보다 큰 사진의 보일 부분

type Props = {
  layout: Layout;
  cells: CellView[];
  /** 화면에 그릴 틀의 너비(dp). 높이는 9:16이다. */
  width: number;
  token: string | null;
  boardId: string;
  onCell?: (slot: number, cell: CellView | undefined) => void;
  /** 0~1이면 경로를 그 만큼만 그린다(영상 미리보기). 생략하면 전체. */
  progress?: number;
};

/** 판 전체. 칸 네 개를 배치대로 놓는다. 영상 미리보기도 같은 모양을 쓴다. */
export function DrawingBoard({ layout, cells, width, token, boardId, onCell, progress }: Props) {
  const scale = width / FRAME.width;
  const height = FRAME.height * scale;
  const rects = cellRects(layout);
  return (
    <View style={{ width, height, backgroundColor: Colors.border }}>
      {rects.map((r, slot) => {
        const cell = cells.find((c) => c.slot === slot);
        return (
          <Pressable key={slot} disabled={!onCell} onPress={() => onCell?.(slot, cell)}
            accessibilityRole="button"
            accessibilityLabel={cell ? (cell.hidden ? '숨긴 칸' : `${cell.name} 칸`) : `${slot + 1}번 빈 칸`}
            style={{ position: 'absolute', left: r.x * scale, top: r.y * scale, width: r.width * scale, height: r.height * scale }}>
            <CellContent layout={layout} cell={cell} boardId={boardId} token={token}
              width={r.width * scale} height={r.height * scale} frameScale={scale} rect={r} progress={progress} />
          </Pressable>
        );
      })}
    </View>
  );
}

function CellContent({ layout, cell, token, width, height, frameScale, rect, progress }: {
  layout: Layout; cell: CellView | undefined; boardId: string; token: string | null; progress?: number;
  width: number; height: number; frameScale: number; rect: { x: number; y: number; width: number; height: number };
}) {
  const [photo, setPhoto] = useState<{ width: number; height: number } | null>(null);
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
  const stat = {
    statStyle: cell.statStyle ?? DEFAULT_STAT.statStyle, statSize: cell.statSize ?? DEFAULT_STAT.statSize,
    showTime: cell.showTime ?? DEFAULT_STAT.showTime, showPace: cell.showPace ?? DEFAULT_STAT.showPace,
    name: cell.name ?? '', record: cell.record,
  };
  const index = defaultBackgroundIndex(cell.background);
  const barHeight = Math.max(10, Math.min(16, width / 12)) * sizeScale(stat.statSize) * 1.4 + 16;
  // 띠는 칸 아래를 덮으므로 경로가 띠 위에 들어가게 높이를 줄인다
  const routeBox = layout === 'ROWS_4'
    ? { width: width * 0.45, height: stat.statStyle === 'BAR' ? Math.max(40, height - barHeight) : height }
    : { width, height: height * (stat.statStyle === 'BAR' ? 0.6 : 0.66) };
  // 전체 경로로 자리를 잡고, 진행 중이면 앞부분만 그린다(처음 그린 모양이 흔들리지 않게)
  const full = routePath(cell.record.points, routeBox.width, routeBox.height);
  const path = progress === undefined || progress >= 1 ? full : partialPath(full, progress);

  let background: React.ReactNode = null;
  if (index >= 0) {
    background = <Image source={drawingBackgroundSource(DRAWING_BACKGROUNDS[index], layout)} style={styles.fill} contentFit="cover" />;
  } else if (cell.photoUrl && apiBase && token) {
    // 사진은 9:16 틀을 덮게 맞춘 뒤 칸 크기만큼의 창만 보인다(FRD §6)
    const region = photo && visibleRegion(photo, rect, cell.cropX ?? 0.5, cell.cropY ?? 0.5);
    const s = photo ? Math.max(FRAME.width / photo.width, FRAME.height / photo.height) * frameScale : 1;
    background = (
      <Image
        source={{ uri: `${apiBase}${cell.photoUrl}`, headers: { Authorization: `Bearer ${token}` } }}
        onLoad={(e) => setPhoto({ width: e.source.width, height: e.source.height })}
        style={region && photo
          ? { position: 'absolute', left: -region.x * s, top: -region.y * s, width: photo.width * s, height: photo.height * s }
          : styles.fill}
        contentFit="fill" />
    );
  }
  return (
    <View style={[styles.fill, styles.clip, cell.mine && styles.mine]}>
      {background}
      <View style={[styles.fill, { backgroundColor: 'rgba(11,13,16,0.38)' }]} />
      <View style={layout === 'ROWS_4' ? styles.row : styles.column}>
        <Svg width={routeBox.width} height={routeBox.height}>
          <Path d={path} stroke={Colors.lineWarm} strokeWidth={Math.max(2, width / 70)} fill="none"
            strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
        {cell.statStyle !== 'BAR' && (
          <View style={[styles.text, layout === 'ROWS_4' && { flex: 1 }]}>
            <StatBlock {...stat} width={layout === 'ROWS_4' ? width * 0.55 : width} />
          </View>
        )}
      </View>
      {cell.statStyle === 'BAR' && <StatBar {...stat} width={width} />}
      {cell.mine && <View style={styles.mineTag}><Text style={styles.mineTagText}>내 칸</Text></View>}
    </View>
  );
}

/** "M x y L x y ..." 경로의 앞쪽 비율만 남긴다. */
export function partialPath(path: string, progress: number): string {
  const parts = path.split(' L');
  const keep = Math.max(2, Math.ceil(parts.length * Math.max(0, progress)));
  return parts.length < 2 ? path : parts.slice(0, keep).join(' L');
}

/** 칸 수 요약(채운 칸 / 4칸). */
export const filledText = (board: BoardView) => `${board.filled} / 4칸 채움`;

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
  mine: { borderWidth: 2, borderColor: Colors.accent },
  mineTag: { position: 'absolute', top: 6, left: 6, backgroundColor: Colors.accent, borderRadius: 8, paddingHorizontal: 6, paddingVertical: 2 },
  mineTagText: { color: Colors.accentText, fontFamily: Fonts.sansBold, fontSize: 10 },
  row: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  column: { flex: 1 },
  text: { paddingHorizontal: 8, paddingBottom: 6, gap: 1, alignItems: 'center' },
});
