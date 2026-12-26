import { requestOf, uploadCell } from './cell-upload';
import type { BoardView, CellRequest, CellView } from './drawing';

// FRD §5 올리기, §7 다시 꾸미기
const mockApi = { fillCell: jest.fn(), getBoard: jest.fn(), removeCell: jest.fn(), uploadCellPhoto: jest.fn() };
jest.mock('./drawing', () => {
  class DrawingError extends Error { code: string; constructor(code: string) { super(code); this.code = code; } }
  return {
    DrawingError, PHOTO_BACKGROUND: 'photo', presetOf: (v: string) => v ?? 'default-drawing',
    myCell: (b: { cells: { mine: boolean }[] }) => b.cells.find((c) => c.mine) ?? null,
    fillCell: (...a: unknown[]) => mockApi.fillCell(...a), getBoard: (...a: unknown[]) => mockApi.getBoard(...a),
    removeCell: (...a: unknown[]) => mockApi.removeCell(...a), uploadCellPhoto: (...a: unknown[]) => mockApi.uploadCellPhoto(...a),
  };
});
const { DrawingError } = jest.requireMock('./drawing');

const record = { startedAt: 1, durationSeconds: 1800, distanceMeters: 5000, points: [] };
const body = (over: Partial<CellRequest> = {}): CellRequest => ({ name: '현수', background: 'default-1', record, ...over });
const cell = (over: Partial<CellView> = {}): CellView => ({
  slot: 3, mine: true, hidden: false, name: '현수', background: 'default-2', cropX: null, cropY: null, photoUrl: null, record,
  caption: '한 바퀴', routeScale: 0.7, showTime: true, showPace: false, routeStyle: 'trace', ...over,
});
const board = (mine: CellView | null) => ({ id: 'b', cells: mine ? [mine] : [] }) as unknown as BoardView;

beforeEach(() => {
  Object.values(mockApi).forEach((f) => f.mockReset());
  mockApi.fillCell.mockResolvedValue(board(cell()));
  mockApi.getBoard.mockResolvedValue(board(cell({ photoUrl: '/p?v=1' })));
  mockApi.removeCell.mockResolvedValue(undefined);
  mockApi.uploadCellPhoto.mockResolvedValue(undefined);
});

test('기본 배경이면 칸만 올린다', async () => {
  await uploadCell({ id: 'b', mine: null, body: body(), photo: null });
  expect(mockApi.fillCell).toHaveBeenCalledTimes(1);
  expect(mockApi.uploadCellPhoto).not.toHaveBeenCalled();
});

test('사진은 서버가 배정한 칸에 올리고, 사진 주소가 담긴 것을 돌려준다', async () => {
  const done = await uploadCell({ id: 'b', mine: null, body: body({ background: 'photo' }), photo: 'file:///a.jpg' });
  expect(mockApi.uploadCellPhoto).toHaveBeenCalledWith('b', 3, 'file:///a.jpg', expect.anything());
  expect(done.cells[0].photoUrl).toBe('/p?v=1');
});

test('친구와 동시에 올려 겹치면 한 번 더 보낸다', async () => {
  mockApi.fillCell.mockRejectedValueOnce(new DrawingError('SLOT_TAKEN', 409));
  await uploadCell({ id: 'b', mine: null, body: body(), photo: null });
  expect(mockApi.fillCell).toHaveBeenCalledTimes(2);
});

test('다른 기기에서 이미 올렸으면 그 칸을 바꾼다', async () => {
  mockApi.fillCell.mockRejectedValueOnce(new DrawingError('ALREADY_HAS_CELL', 409));
  await uploadCell({ id: 'b', mine: null, body: body(), photo: null });
  expect(mockApi.fillCell).toHaveBeenLastCalledWith('b', 3, expect.anything(), undefined);
});

test('처음 올리다 사진에서 실패하면 칸을 지워 친구에게 반쪽만 보이지 않게 한다', async () => {
  mockApi.uploadCellPhoto.mockRejectedValueOnce(new DrawingError('NETWORK'));
  await expect(uploadCell({ id: 'b', mine: null, body: body({ background: 'photo' }), photo: 'file:///a.jpg' })).rejects.toThrow('NETWORK');
  await uploadCell({ id: 'b', mine: null, body: body(), photo: null });
  expect(mockApi.removeCell).toHaveBeenCalledWith('b', 3);
  // 지우는 것이 끝난 뒤에 다시 올린다
  expect(mockApi.removeCell.mock.invocationCallOrder[0]).toBeLessThan(mockApi.fillCell.mock.invocationCallOrder[1]);
});

test('다시 꾸미다 사진에서 실패하면 올려 둔 모습으로 되돌린다', async () => {
  const mine = cell();
  mockApi.uploadCellPhoto.mockRejectedValueOnce(new DrawingError('NETWORK'));
  await expect(uploadCell({ id: 'b', mine, body: body({ background: 'photo' }), photo: 'file:///a.jpg' })).rejects.toThrow('NETWORK');
  await uploadCell({ id: 'b', mine, body: body(), photo: null });
  expect(mockApi.removeCell).not.toHaveBeenCalled();
  expect(mockApi.fillCell.mock.calls[1]).toEqual(['b', 3, requestOf(mine)]);
});

test('서버가 거절하면 저장된 것이 없으니 되돌리지 않는다', async () => {
  mockApi.fillCell.mockRejectedValueOnce(new DrawingError('CLOSED', 409));
  await expect(uploadCell({ id: 'b', mine: null, body: body(), photo: null })).rejects.toThrow('CLOSED');
  await uploadCell({ id: 'b', mine: null, body: body(), photo: null });
  expect(mockApi.removeCell).not.toHaveBeenCalled();
});

test('취소하면 서버에 닿았는지 확인하고 닿았으면 지운다', async () => {
  const stop = new AbortController();
  mockApi.fillCell.mockImplementationOnce(async () => { stop.abort(); throw new DrawingError('CANCELLED'); });
  await expect(uploadCell({ id: 'b', mine: null, body: body(), photo: null, signal: stop.signal })).rejects.toThrow('CANCELLED');
  await uploadCell({ id: 'b', mine: null, body: body(), photo: null });
  expect(mockApi.removeCell).toHaveBeenCalledWith('b', 3);
});

test('올려 둔 칸을 다시 보낼 때 꾸민 값이 모두 남는다', () => {
  expect(requestOf(cell({ background: 'photo', cropX: 0.2, cropY: 0.9 }))).toEqual({
    name: '현수', background: 'photo', caption: '한 바퀴', routeScale: 0.7, showTime: true, showPace: false, routeStyle: 'trace', record, cropX: 0.2, cropY: 0.9,
  });
});
