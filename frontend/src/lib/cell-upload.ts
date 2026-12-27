import { DrawingError, PHOTO_BACKGROUND, fillCell, getBoard, myCell, presetOf, stagePhoto, type BoardView, type CellRequest, type CellView } from './drawing';

// FRD: docs/specs/frd/group-drawing.md §5 올리기, §7 다시 꾸미기
// 사진을 먼저 보내고, 칸은 마지막 요청 하나로 한 번에 바꾼다. 그 전에 멈추면 친구가 보는 모습은 그대로라 되돌릴 것이 없다.

const cancelled = () => new DrawingError('CANCELLED', 0);

async function put(id: string, slot: number, body: CellRequest): Promise<BoardView> {
  try {
    return await fillCell(id, slot, body);
  } catch (e) {
    if (!(e instanceof DrawingError)) throw e;
    // 칸은 서버가 올린 순서대로 배정한다. 친구와 동시에 올려 겹치면 한 번 더 보낸다
    if (e.code === 'SLOT_TAKEN') return fillCell(id, slot, body);
    // 그사이 다른 기기에서 올렸다. 그 칸을 바꾼다
    const cell = e.code === 'ALREADY_HAS_CELL' ? myCell(await getBoard(id)) : null;
    if (!cell) throw e;
    return fillCell(id, cell.slot, body);
  }
}

/** 서버의 내 칸이 올리려던 모습인지. 사진을 새로 올렸으면 사진도 바뀌어 있어야 한다. */
function isSaved(cell: CellView, before: CellView | null, body: CellRequest): boolean {
  return cell.name === body.name && (cell.caption ?? '') === (body.caption ?? '') && cell.background === body.background
    && presetOf(cell.routeStyle) === presetOf(body.routeStyle) && cell.record?.startedAt === body.record.startedAt
    && (body.routeScale === undefined || cell.routeScale === body.routeScale)
    && (body.showTime === undefined || cell.showTime === body.showTime) && (body.showPace === undefined || cell.showPace === body.showPace)
    && (body.background !== PHOTO_BACKGROUND || (cell.cropX === body.cropX && cell.cropY === body.cropY))
    && (!body.photoKey || (cell.photoUrl !== null && cell.photoUrl !== before?.photoUrl));
}

/**
 * 내 러닝을 올리거나 바꾼다. photo는 새로 올릴 사진 파일이다(바꾸지 않았으면 null).
 * onProgress는 사진을 올린 비율(0~1)이다. signal로 멈추면 CANCELLED 오류가 난다.
 * onSaving을 부른 뒤에는 멈출 수 없다. 그때부터 친구가 보는 모습이 바뀐다.
 */
export async function uploadCell({ id, body, photo, signal, onProgress, onSaving }: {
  id: string; body: CellRequest; photo: string | null; signal?: AbortSignal; onProgress?: (ratio: number) => void; onSaving?: () => void;
}): Promise<BoardView> {
  // 기기에 둔 모습은 오래됐을 수 있다. 다른 기기에서 올리거나 바꾼 칸을 알려고 먼저 받는다. 쉬던 서버도 이때 깨어난다
  const before = myCell(await getBoard(id, signal));
  if (body.background === PHOTO_BACKGROUND && !photo && !before?.photoUrl) throw new DrawingError('PHOTO_GONE', 400);
  const request = photo ? { ...body, photoKey: await stagePhoto(id, photo, { signal, onProgress }) } : body;
  if (signal?.aborted) throw cancelled();
  onSaving?.();
  try {
    return await put(id, before?.slot ?? 0, request);
  } catch (e) {
    // 먼저 올린 사진이 그새 지워졌다. 취소한 사진이 늦게 도착하면 그렇다. 기기에 사진이 있어서 다시 올리면 된다
    if (photo && e instanceof DrawingError && e.code === 'INVALID_PHOTO') throw new DrawingError('NETWORK', 0);
    if (e instanceof DrawingError && e.status >= 400 && e.status < 500) throw e;
    // 응답을 받지 못했다. 서버에는 저장됐을 수 있어서 한 번 확인한다
    const now = await getBoard(id).catch(() => null);
    const cell = now && myCell(now);
    if (now && cell && isSaved(cell, before, request)) return now;
    throw e;
  }
}
