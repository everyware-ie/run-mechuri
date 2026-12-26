import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Colors, Fonts } from '@/constants/theme';
import { CELL_BASE } from '@/lib/cell-caption';
import { FRAME } from '@/lib/drawing';
import type { PosterTile } from '@/lib/drawing-export';
import { RunFace } from './board-cell';
import { SHADE } from './cell-face';

// FRD: docs/specs/frd/group-drawing.md §9 한 장의 모양
// 저장하는 영상과 사진의 미리보기. 네이티브(BoardClip.swift)가 같은 자리와 크기로 파일을 그린다.

/** 칸 너비 358 기준의 자리와 크기. BoardClip.swift BoardCellSpec과 같다. 워터마크도 칸의 글자와 같은 비율이라 두 줄일 때 경로를 덮지 않는다. */
export const SEAT = { nameSize: 20, nameLine: 27, textSize: 15, textLine: 21, border: 1.5 } as const;
export const MARK = { right: 16, top: 12, size: 15, line: 21, opacity: 0.82 } as const;

type Props = {
  tiles: PosterTile[];
  /** 화면에 그릴 너비. 높이는 9:16이다 */
  width: number;
  token: string | null;
  /** 영상처럼 되풀이해 그린다. 아니면 다 그려진 모습이다 */
  playing: boolean;
};

export const posterHeight = (width: number) => width * FRAME.height / FRAME.width;

export const BoardPoster = memo(function BoardPoster({ tiles, width, token, playing }: Props) {
  const scale = width / FRAME.width;
  const u = (tiles[0]?.rect.width ?? 0) * scale / CELL_BASE;
  const names = tiles.flatMap((t) => ('cell' in t && t.cell.name ? [t.cell.name] : []));
  const seats = tiles.flatMap((t) => ('seat' in t ? [t.seat.name] : []));
  const label = `${names.join(', ')}의 러닝을 모은 한 장${seats.length > 0 ? `. 아직 안 올린 ${seats.join(', ')}의 자리 포함` : ''}`;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} style={[styles.board, { width, height: posterHeight(width) }]}>
      {tiles.map((tile) => {
        const w = tile.rect.width * scale, h = tile.rect.height * scale;
        const seat = 'seat' in tile ? tile.seat : null;
        return (
          <View key={seat ? `seat-${seat.key}` : `cell-${'cell' in tile ? tile.cell.slot : ''}`}
            style={[styles.tile, { left: tile.rect.x * scale, top: tile.rect.y * scale, width: w, height: h }]}>
            {'cell' in tile
              ? <RunFace cell={tile.cell} name={tile.cell.name ?? ''} width={w} height={h} token={token} play={playing ? 1 : 0} loop />
              : <SeatFace name={tile.seat.name} text={tile.seat.text} unit={w / CELL_BASE} />}
          </View>
        );
      })}
      <Text allowFontScaling={false} style={[styles.mark, { right: MARK.right * u, top: MARK.top * u, fontSize: MARK.size * u, lineHeight: MARK.line * u, textShadowRadius: 6 * u, padding: SHADE * u, margin: -SHADE * u }]}>Runary</Text>
    </View>
  );
});

function SeatFace({ name, text, unit }: { name: string; text: string; unit: number }) {
  return (
    <View style={[styles.seat, { borderWidth: SEAT.border * unit }]}>
      <Text allowFontScaling={false} numberOfLines={1} style={[styles.seatName, { fontSize: SEAT.nameSize * unit, lineHeight: SEAT.nameLine * unit }]}>{name}</Text>
      <Text allowFontScaling={false} numberOfLines={1} style={[styles.seatText, { fontSize: SEAT.textSize * unit, lineHeight: SEAT.textLine * unit }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  board: { backgroundColor: Colors.bgCard, overflow: 'hidden' },
  tile: { position: 'absolute', overflow: 'hidden' },
  mark: {
    position: 'absolute', opacity: MARK.opacity, color: '#fff', fontFamily: Fonts.sansBold,
    textShadowColor: 'rgba(0,0,0,0.6)', textShadowOffset: { width: 0, height: 1 },
  },
  seat: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#11161B', borderColor: 'rgba(237,241,245,0.16)' },
  seatName: { fontFamily: Fonts.sansBold, color: '#fff' },
  seatText: { fontFamily: Fonts.sans, color: '#A3ACB8' },
});
