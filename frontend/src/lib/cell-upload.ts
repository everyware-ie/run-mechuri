import {
  DrawingError, PHOTO_BACKGROUND, fillCell, getBoard, myCell, presetOf, removeCell, uploadCellPhoto,
  type BoardView, type CellRequest, type CellView,
} from './drawing';

// FRD: docs/specs/frd/group-drawing.md §5 올리기, §7 다시 꾸미기
// 칸을 먼저 올리고 사진을 이어서 올린다. 중간에 멈추면 친구에게 사진 없는 칸이 보이므로 올리기 전으로 되돌린다.

/** 올려 둔 칸을 그대로 다시 보낼 때의 값 */
export const requestOf = (cell: CellView): CellRequest => ({
  name: cell.name ?? '', background: cell.background ?? 'default-1', caption: cell.caption ?? '',
  routeScale: cell.routeScale ?? undefined, showTime: cell.showTime ?? undefined, showPace: cell.showPace ?? undefined,
  routeStyle: presetOf(cell.routeStyle), record: cell.record!,
  ...(cell.background === PHOTO_BACKGROUND ? { cropX: cell.cropX ?? 0.5, cropY: cell.cropY ?? 0.5 } : {}),
});

async function put(id: string, slot: number, body: CellRequest, signal?: AbortSignal): Promise<BoardView> {
  try {
    return await fillCell(id, slot, body, signal);
  } catch (e) {
    if (!(e instanceof DrawingError)) throw e;
    // 칸은 서버가 올린 순서대로 배정한다. 친구와 동시에 올려 겹치면 한 번 더 보낸다
    if (e.code === 'SLOT_TAKEN') return fillCell(id, slot, body, signal);
    // 다른 기기에서 이미 올렸다. 그 칸을 바꾼다
    const cell = e.code === 'ALREADY_HAS_CELL' ? myCell(await getBoard(id)) : null;
    if (!cell) throw e;
    return fillCell(id, cell.slot, body, signal);
  }
}

async function undo(id: string, mine: CellView | null, body: CellRequest, saved: BoardView | null) {
  try {
    if (!mine) {
      const cell = myCell(saved ?? await getBoard(id));
      if (cell) await removeCell(id, cell.slot);
    } else if (mine.record && (mine.background !== PHOTO_BACKGROUND || body.background === PHOTO_BACKGROUND)) {
      // 사진에서 기본 배경으로 바꿨으면 서버가 옛 사진을 이미 지워서 되돌릴 수 없다
      await fillCell(id, mine.slot, requestOf(mine));
    }
  } catch { /* 연결이 끊겼으면 그대로 둔다. 다시 올리면 바로잡힌다 */ }
}

/** 되돌리는 중에 다시 올리면 새로 올린 것이 지워질 수 있어서 끝나기를 기다린다. */
let undoing: Promise<void> = Promise.resolve();

/**
 * 내 러닝을 올리거나 바꾼다. mine은 이미 올린 칸, photo는 새로 올릴 사진 파일이다(바꾸지 않았으면 null).
 * onProgress는 사진을 올린 비율(0~1)이다. signal로 멈추면 CANCELLED 오류가 난다.
 */
export async function uploadCell({ id, mine, body, photo, signal, onProgress }: {
  id: string; mine: CellView | null; body: CellRequest; photo: string | null; signal?: AbortSignal; onProgress?: (ratio: number) => void;
}): Promise<BoardView> {
  await undoing;
  let saved: BoardView | null = null;
  try {
    saved = await put(id, mine?.slot ?? 0, body, signal);
    const cell = myCell(saved);
    if (!photo || !cell) return saved;
    await uploadCellPhoto(id, cell.slot, photo, { signal, onProgress });
  } catch (e) {
    if (saved || signal?.aborted) undoing = undo(id, mine, body, saved);
    throw e;
  }
  // 사진 주소가 새로 생겼다. 못 받아도 올린 것은 그대로다
  const after = await getBoard(id).catch(() => null);
  return after ?? saved;
}
