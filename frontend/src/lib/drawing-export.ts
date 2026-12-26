import { Asset } from 'expo-asset';
import * as FileSystem from 'expo-file-system/legacy';

import { DRAWING_BACKGROUNDS } from '@/constants/drawing-backgrounds';
import { apiBase } from '@/lib/account';
import {
  DEFAULT_STAT, DIVIDER, FRAME, cellRects, defaultBackgroundIndex, routePoints, statTexts, strokeOf, type BoardView, type CellView, type ClipMode,
} from '@/lib/drawing';
import RouteRenderer from '../../modules/route-renderer/src/RouteRendererModule';
import type { BoardClipCell } from '../../modules/route-renderer/src/RouteRenderer.types';

// FRD: docs/specs/frd/group-drawing.md §9 이미지와 영상 만들기
// 이미지는 화면의 판을 1080x1920으로 찍고, 영상은 칸마다 경로가 그려지는 mp4로 합성한다.

/** 이미지와 영상에 들어가는 칸: 기록이 있고 숨기지 않은 칸 */
export const exportableCells = (board: BoardView): CellView[] =>
  board.cells.filter((c) => !!c.record && !c.hidden).sort((a, b) => a.slot - b.slot);

/** 네이티브 영상 합성에 넘길 칸들. paths는 칸 번호별 배경 파일(로컬 경로). 배경이 없는 칸은 뺀다. 네이티브는 아직 선 두 가지만 그린다. */
export function boardClipCells(board: BoardView, paths: Record<number, string>): BoardClipCell[] {
  const shown = exportableCells(board);
  const rects = cellRects(Math.max(1, shown.length), FRAME, DIVIDER);
  const out: BoardClipCell[] = [];
  for (const [order, cell] of shown.entries()) {
    const rect = rects[order];
    const record = cell.record;
    const backgroundPath = paths[cell.slot];
    if (!rect || !record || !backgroundPath) continue;
    const side = rect.height * (cell.routeScale ?? DEFAULT_STAT.routeScale);
    const t = statTexts(record, cell.name ?? '', { showTime: cell.showTime ?? DEFAULT_STAT.showTime, showPace: cell.showPace ?? DEFAULT_STAT.showPace });
    out.push({
      x: rect.x, y: rect.y, width: rect.width, height: rect.height,
      kind: defaultBackgroundIndex(cell.background) >= 0 ? 'default' : 'photo',
      backgroundPath,
      cropX: cell.cropX ?? 0.5, cropY: cell.cropY ?? 0.5,
      side, style: strokeOf(cell.routeStyle),
      points: routePoints(record.points, side, side).flatMap((p) => [p.x, p.y]),
      name: t.name, caption: cell.caption ?? '',
      distance: (record.distanceMeters / 1000).toFixed(2),
      sub: [t.time, t.pace].filter(Boolean).join(' · '),
    });
  }
  return out;
}

/** 칸마다 배경 파일을 기기에 준비한다. 기본 배경은 앱에 들어 있고, 사진은 서버에서 받아 온다. */
export async function prepareBackgrounds(board: BoardView, token: string | null): Promise<Record<number, string>> {
  const paths: Record<number, string> = {};
  await Promise.all(exportableCells(board).map(async (cell) => {
    const index = defaultBackgroundIndex(cell.background);
    if (index >= 0) {
      const asset = await Asset.fromModule(DRAWING_BACKGROUNDS[index].image).downloadAsync();
      if (asset.localUri) paths[cell.slot] = asset.localUri;
    } else if (cell.photoUrl && apiBase && token) {
      const target = `${FileSystem.cacheDirectory}board-${board.id}-${cell.slot}.jpg`;
      const result = await FileSystem.downloadAsync(`${apiBase}${cell.photoUrl}`, target, { headers: { Authorization: `Bearer ${token}` } });
      if (result.status === 200) paths[cell.slot] = result.uri;
    }
  }));
  return paths;
}

/** 판을 영상 하나로 만든다. 돌려주는 값은 mp4의 file:// 주소다. */
export async function renderBoardVideo(
  board: BoardView, token: string | null, mode: ClipMode, onProgress?: (p: number) => void,
): Promise<string> {
  const cells = boardClipCells(board, await prepareBackgrounds(board, token));
  if (cells.length === 0) throw new Error('영상에 넣을 칸이 없어요');
  const subscription = RouteRenderer.addListener('onRenderProgress', (e) => onProgress?.(e.progress));
  try {
    const result = await RouteRenderer.renderBoardClip({ cells, mode, outputFileName: `board-${board.id}-${mode}` });
    return result.outputPath;
  } finally {
    subscription.remove();
  }
}

/** 사진 앱에 저장한다. 권한이 없으면 false. */
export async function saveToPhotoLibrary(fileUri: string): Promise<boolean> {
  const { requestPermissionsAsync } = await import('expo-media-library');
  const { saveToLibraryAsync } = await import('expo-media-library/legacy');
  const { status } = await requestPermissionsAsync(true);
  if (status !== 'granted') return false;
  await saveToLibraryAsync(fileUri);
  return true;
}
