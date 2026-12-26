import { cheererName, cheersOf, cheersSent, myCheer, sendCheer, withMyCheer } from './cheer';
import type { BoardView, Cheer } from './drawing';

// FRD: group-drawing §15 응원
const mockSent: string[] = [];
let mockHold: Promise<void> = Promise.resolve();
jest.mock('@/lib/drawing', () => ({
  putCheer: async (_id: string, { slot }: { slot: number }, kind: string) => { await mockHold; mockSent.push(`${slot}:${kind}`); if (kind === 'COOL' && slot === 9) throw new Error('끊김'); },
  dropCheer: async (_id: string, { slot }: { slot: number }) => { mockSent.push(`${slot}:취소`); },
}));

const friend: Cheer = { name: '하늘', kind: 'WELL_DONE', mine: false };
const board = (cheers?: Cheer[]) => ({ id: 'b', cells: [{ slot: 1, cheers }, { slot: 2, cheers: [friend] }] }) as unknown as BoardView;

const at = { slot: 1 };

describe('내 응원', () => {
  it('누르면 가장 새것으로 앞에 오고, 다른 것을 누르면 바뀌고, 하나만 남는다', () => {
    const first = withMyCheer(board([friend]), at, 'COOL');
    expect(first.cells[0].cheers).toEqual([{ name: '', kind: 'COOL', mine: true }, friend]);
    const changed = withMyCheer(first, at, 'TOGETHER');
    expect(changed.cells[0].cheers!.map((c) => c.kind)).toEqual(['TOGETHER', 'WELL_DONE']);
    expect(myCheer(changed.cells[0])).toBe('TOGETHER');
    expect(withMyCheer(changed, at, null).cells[0].cheers).toEqual([friend]);
  });
  it('다른 칸은 그대로 두고, 같은 응원이면 순서를 바꾸지 않는다', () => {
    const mineLast = board([friend, { name: '', kind: 'COOL', mine: true }]);
    expect(withMyCheer(mineLast, at, 'COOL').cells[0].cheers![0]).toBe(friend);
    expect(withMyCheer(mineLast, at, null).cells[1].cheers).toEqual([friend]);
  });
  it('보는 사이 그 자리를 다른 친구가 받았으면 그 친구에게 붙이지 않는다', () => {
    const now = { id: 'b', cells: [{ slot: 1, key: '20', cheers: [] }] } as unknown as BoardView;
    expect(withMyCheer(now, { slot: 1, key: '10' }, 'COOL').cells[0].cheers).toEqual([]);
    expect(withMyCheer(now, { slot: 1, key: '20' }, 'COOL').cells[0].cheers).toHaveLength(1);
  });
  it('저장된 옛 응답에 응원이 없어도 열린다', () => {
    expect(cheersOf(board().cells[0])).toEqual([]);
    expect(myCheer(board().cells[0])).toBeNull();
    expect(withMyCheer(board(), at, 'COOL').cells[0].cheers).toHaveLength(1);
  });
  it('앱이 모르는 응원은 보이지 않고, 내 것은 나로 쓴다', () => {
    expect(cheersOf({ cheers: [{ name: '예린', kind: 'NEW_ONE' as never, mine: false }, friend] })).toEqual([friend]);
    expect(cheererName({ ...friend, mine: true })).toBe('나');
  });
});

it('빨리 여러 번 눌러도 누른 순서대로 하나씩 보내고, 앞의 것이 실패해도 다음 것을 보낸다', async () => {
  let open = () => {};
  mockHold = new Promise((r) => { open = r; });
  const a = sendCheer('b', { slot: 9 }, 'COOL'), b = sendCheer('b', { slot: 9 }, 'TOGETHER'), c = sendCheer('b', { slot: 9 }, null);
  await Promise.resolve();
  expect(mockSent).toEqual([]);
  open();
  await expect(a).rejects.toThrow('끊김');
  await Promise.all([b, c, cheersSent()]);
  expect(mockSent).toEqual(['9:COOL', '9:TOGETHER', '9:취소']);
});
