import { dropCheer, putCheer, type BoardView, type CellView, type Cheer, type CheerKind } from '@/lib/drawing';

// FRD: docs/specs/frd/group-drawing.md §15 응원
// 한 사람이 러닝 하나에 하나만 보낸다. 누르는 즉시 화면에 보이고 서버에는 누른 순서대로 하나씩 보낸다.

export const CHEERS: { kind: CheerKind; label: string }[] = [
  { kind: 'WELL_DONE', label: '잘 뛰었어요' }, { kind: 'COOL', label: '멋져요' }, { kind: 'TOGETHER', label: '같이 뛰어요' },
];
/** 앱이 모르는 응원(나중에 늘어난 것)은 null이고 보이지 않는다. */
export const cheerLabel = (kind: string) => CHEERS.find((c) => c.kind === kind)?.label ?? null;
export const cheererName = (c: Cheer) => (c.mine ? '나' : c.name);

/** 이 러닝에 보일 응원. 새것이 앞이다. 저장된 옛 응답에는 없을 수 있다. */
export const cheersOf = (cell: Pick<CellView, 'cheers'>): Cheer[] => (cell.cheers ?? []).filter((c) => cheerLabel(c.kind) !== null);
export const myCheer = (cell: Pick<CellView, 'cheers'>): CheerKind | null => cell.cheers?.find((c) => c.mine)?.kind ?? null;

/** 내 응원을 바꾼 모습. null이면 취소한 것이다. 바꾼 것이 가장 새것이 된다. */
export function withMyCheer(board: BoardView, slot: number, kind: CheerKind | null): BoardView {
  return {
    ...board,
    cells: board.cells.map((cell) => {
      if (cell.slot !== slot || myCheer(cell) === kind) return cell;
      const others = (cell.cheers ?? []).filter((c) => !c.mine);
      return { ...cell, cheers: kind ? [{ name: '', kind, mine: true }, ...others] : others };
    }),
  };
}

let last: Promise<unknown> = Promise.resolve();
/** 보낸 것이 순서대로 도착하도록 앞의 것이 끝난 뒤에 보낸다. */
export function sendCheer(id: string, slot: number, kind: CheerKind | null): Promise<void> {
  const next = last.catch(() => {}).then(() => (kind ? putCheer(id, slot, kind) : dropCheer(id, slot)));
  last = next;
  return next;
}
/** 보내는 중인 응원이 끝날 때까지 기다린다. 그 전에 받은 모습에는 방금 누른 것이 없을 수 있다. */
export const cheersSent = () => last.then(() => {}, () => {});
