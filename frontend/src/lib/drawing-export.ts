import { Asset } from 'expo-asset';
import * as FileSystem from 'expo-file-system/legacy';

import { DRAWING_BACKGROUNDS } from '@/constants/drawing-backgrounds';
import { apiBase } from '@/lib/account';
import { CELL_BASE, captionLines } from '@/lib/cell-caption';
import {
  DEFAULT_STAT, FRAME, MAX_CELLS, cellRects, cellRoute, defaultBackgroundIndex, presetOf, statTexts, type BoardView, type CellRecord, type CellView, type Rect,
} from '@/lib/drawing';
import { lightingDistanceMeters } from '@/lib/segment-lighting';
import RouteRenderer from '../../modules/route-renderer/src/RouteRendererModule';
import type { BoardClipCell } from '../../modules/route-renderer/src/RouteRenderer.types';

// FRD: docs/specs/frd/group-drawing.md §9 이미지와 영상 만들기
// 미리보기(board-poster.tsx)와 저장하는 파일(BoardClip.swift)이 여기서 정한 칸을 똑같이 그린다.

type FilledCell = CellView & { record: CellRecord };
/** 아직 안 올린 사람의 자리 */
export type PosterSeat = { key: string; name: string; text: string };
/** 한 장에 들어가는 자리 하나. rect는 1080×1920 틀 안의 자리다. */
export type PosterTile = { rect: Rect; cell: FilledCell } | { rect: Rect; seat: PosterSeat };

/** 이미지와 영상에 들어가는 칸: 기록이 있고 숨기지 않은 칸. 모두에게 같도록 올린 순서로 둔다. */
export const exportableCells = (board: BoardView): FilledCell[] =>
  board.cells.filter((c): c is FilledCell => !!c.record && !c.hidden).sort((a, b) => a.slot - b.slot);

/** 한 장의 구성. 빈 자리도 칸으로 세고 맨 아래에 둔다. */
export function posterTiles(board: BoardView, seats: PosterSeat[] = []): PosterTile[] {
  const cells = exportableCells(board);
  const items = [...cells.map((cell) => ({ cell })), ...seats.map((seat) => ({ seat }))].slice(0, MAX_CELLS);
  const rects = cellRects(items.length);
  return items.map((item, i) => ({ rect: rects[i], ...item }));
}

/** 네이티브에 넘길 칸들. paths는 칸 번호별 배경 파일이고, 없으면 배경 없이 그린다(미리보기와 같다). */
export function boardClipCells(tiles: PosterTile[], paths: Record<number, string>): BoardClipCell[] {
  return tiles.map((tile): BoardClipCell => {
    if ('seat' in tile) return { ...tile.rect, seat: true, name: tile.seat.name, sub: tile.seat.text };
    const { rect, cell } = tile;
    const { record } = cell;
    const scale = cell.routeScale ?? DEFAULT_STAT.routeScale;
    const route = (width: number) => cellRoute(record.points, width, rect.height * width / rect.width, scale);
    const t = statTexts(record, cell.name ?? '', { showTime: cell.showTime ?? DEFAULT_STAT.showTime, showPace: cell.showPace ?? DEFAULT_STAT.showPace });
    return {
      ...rect,
      kind: defaultBackgroundIndex(cell.background) >= 0 ? 'default' : 'photo',
      backgroundPath: paths[cell.slot] ?? '',
      cropX: cell.cropX ?? 0.5, cropY: cell.cropY ?? 0.5,
      preset: presetOf(cell.routeStyle), meters: lightingDistanceMeters(record.distanceMeters, record.points),
      points: route(FRAME.width).flatMap((p) => [p.x, p.y]),
      name: t.name, captionLines: captionLines(cell.caption ?? '', route(CELL_BASE)).lines,
      distance: (record.distanceMeters / 1000).toFixed(2),
      sub: [t.time, t.pace].filter(Boolean).join(' · '),
    };
  });
}

/** 칸마다 배경 파일을 기기에 준비한다. 기본 배경은 앱에 들어 있고, 사진은 서버에서 받아 온다. */
export async function prepareBackgrounds(boardId: string, tiles: PosterTile[], token: string | null): Promise<Record<number, string>> {
  const paths: Record<number, string> = {};
  await Promise.all(tiles.map(async (tile) => {
    if ('seat' in tile) return;
    const { cell } = tile;
    const index = defaultBackgroundIndex(cell.background);
    if (index >= 0) {
      const asset = await Asset.fromModule(DRAWING_BACKGROUNDS[index].image).downloadAsync();
      if (asset.localUri) paths[cell.slot] = asset.localUri;
    } else if (cell.photoUrl && apiBase && token) {
      const target = `${FileSystem.cacheDirectory}board-${boardId}-${cell.slot}.jpg`;
      const result = await FileSystem.downloadAsync(`${apiBase}${cell.photoUrl}`, target, {
        // 기본값(백그라운드)은 iOS가 받을 때를 미룬다. 사용자가 기다리고 있으니 바로 받는다
        sessionType: FileSystem.FileSystemSessionType.FOREGROUND, headers: { Authorization: `Bearer ${token}` },
      });
      if (result.status === 200) paths[cell.slot] = result.uri;
      // 지워진 사진은 화면에서도 비어 보인다. 그 밖에는 사진이 빠진 채로 저장하지 않는다
      else if (result.status !== 404 && result.status !== 410) throw new Error(`사진을 받지 못했어요 (${result.status})`);
    }
  }));
  return paths;
}

type Source = { boardId: string; tiles: PosterTile[]; token: string | null };
const fileName = ({ boardId, tiles }: Source) => `board-${boardId}-${tiles.length}`;

/** 한 장을 영상으로 만든다. 돌려주는 값은 mp4의 file:// 주소다. */
export async function renderBoardVideo(source: Source, onProgress?: (p: number) => void): Promise<string> {
  const cells = boardClipCells(source.tiles, await prepareBackgrounds(source.boardId, source.tiles, source.token));
  const outputFileName = fileName(source);
  const subscription = RouteRenderer.addListener('onRenderProgress', (e) => { if (e.outputFileName === outputFileName) onProgress?.(e.progress); });
  try {
    return (await RouteRenderer.renderBoardClip({ cells, outputFileName })).outputPath;
  } finally {
    subscription.remove();
  }
}

/** 한 장을 사진으로 만든다. 영상의 마지막 장면과 같은 그림이다. */
export async function renderBoardPhoto(source: Source): Promise<string> {
  const cells = boardClipCells(source.tiles, await prepareBackgrounds(source.boardId, source.tiles, source.token));
  return RouteRenderer.renderBoardPhoto({ cells, outputFileName: fileName(source) });
}
