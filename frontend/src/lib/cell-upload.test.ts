import { uploadCell } from './cell-upload';
import type { BoardView, CellRequest, CellView } from './drawing';

// FRD §5 올리기, §7 다시 꾸미기
const mockApi = { fillCell: jest.fn(), getBoard: jest.fn(), stagePhoto: jest.fn() };
jest.mock('./drawing', () => {
  class DrawingError extends Error {
    code: string; status: number;
    constructor(code: string, status = 0) { super(code); this.code = code; this.status = status; }
  }
  return {
    DrawingError, PHOTO_BACKGROUND: 'photo', presetOf: (v: string) => v ?? 'default-drawing',
    myCell: (b: { cells: { mine: boolean }[] }) => b.cells.find((c) => c.mine) ?? null,
    fillCell: (...a: unknown[]) => mockApi.fillCell(...a), getBoard: (...a: unknown[]) => mockApi.getBoard(...a),
    stagePhoto: (...a: unknown[]) => mockApi.stagePhoto(...a),
  };
});
const { DrawingError } = jest.requireMock('./drawing');

const record = { startedAt: 1, durationSeconds: 1800, distanceMeters: 5000, points: [] };
const body = (over: Partial<CellRequest> = {}): CellRequest => ({ name: '현수', background: 'default-1', record, ...over });
const own = body({ background: 'photo', cropX: 0.5, cropY: 0.5 });
const cell = (over: Partial<CellView> = {}): CellView => ({
  slot: 3, mine: true, hidden: false, name: '현수', background: 'default-1', cropX: null, cropY: null, photoUrl: null, record,
  caption: null, routeScale: 0.8, showTime: true, showPace: false, routeStyle: null, ...over,
});
const board = (mine: CellView | null) => ({ id: 'b', cells: mine ? [mine] : [] }) as unknown as BoardView;

beforeEach(() => {
  Object.values(mockApi).forEach((f) => f.mockReset());
  mockApi.fillCell.mockResolvedValue(board(cell()));
  mockApi.getBoard.mockResolvedValue(board(null));
  mockApi.stagePhoto.mockResolvedValue('new.jpg');
});

test('기본 배경이면 칸만 올린다', async () => {
  await uploadCell({ id: 'b', body: body(), photo: null });
  expect(mockApi.fillCell.mock.calls).toEqual([['b', 0, body()]]);
  expect(mockApi.stagePhoto).not.toHaveBeenCalled();
});

test('사진을 먼저 보내고, 칸과 사진을 한 번에 바꾼다', async () => {
  const onSaving = jest.fn();
  await uploadCell({ id: 'b', body: own, photo: 'file:///a.jpg', onSaving });
  expect(mockApi.stagePhoto).toHaveBeenCalledWith('b', 'file:///a.jpg', expect.anything());
  expect(mockApi.fillCell.mock.calls).toEqual([['b', 0, { ...own, photoKey: 'new.jpg' }]]);
  const order = (f: jest.Mock) => f.mock.invocationCallOrder[0];
  expect(order(mockApi.stagePhoto)).toBeLessThan(order(onSaving));
  expect(order(onSaving)).toBeLessThan(order(mockApi.fillCell));
});

test('다른 기기에서 이미 올렸으면 그 칸을 바꾼다. 받고 나서 올렸어도 같다', async () => {
  mockApi.getBoard.mockResolvedValue(board(cell()));
  await uploadCell({ id: 'b', body: body(), photo: null });
  expect(mockApi.fillCell).toHaveBeenLastCalledWith('b', 3, expect.anything());
  mockApi.getBoard.mockResolvedValueOnce(board(null));
  mockApi.fillCell.mockRejectedValueOnce(new DrawingError('ALREADY_HAS_CELL', 409));
  await uploadCell({ id: 'b', body: body(), photo: null });
  expect(mockApi.fillCell.mock.calls.slice(1).map((c) => c[1])).toEqual([0, 3]);
});

test('친구와 동시에 올려 겹치면 한 번 더 보낸다', async () => {
  mockApi.fillCell.mockRejectedValueOnce(new DrawingError('SLOT_TAKEN', 409));
  await uploadCell({ id: 'b', body: body(), photo: null });
  expect(mockApi.fillCell).toHaveBeenCalledTimes(2);
});

test('사진을 보내다 끊기거나 취소하면 칸을 건드리지 않는다. 친구가 보는 모습이 그대로다', async () => {
  mockApi.getBoard.mockResolvedValue(board(cell()));
  mockApi.stagePhoto.mockRejectedValueOnce(new DrawingError('NETWORK'));
  await expect(uploadCell({ id: 'b', body: own, photo: 'file:///a.jpg' })).rejects.toThrow('NETWORK');
  const stop = new AbortController();
  mockApi.stagePhoto.mockImplementationOnce(async () => { stop.abort(); return 'new.jpg'; });
  await expect(uploadCell({ id: 'b', body: own, photo: 'file:///a.jpg', signal: stop.signal })).rejects.toThrow('CANCELLED');
  expect(mockApi.fillCell).not.toHaveBeenCalled();
});

test('먼저 보낸 사진이 그새 지워졌으면 연결 문제처럼 다시 올리게 한다', async () => {
  mockApi.fillCell.mockRejectedValueOnce(new DrawingError('INVALID_PHOTO', 400));
  await expect(uploadCell({ id: 'b', body: own, photo: 'file:///a.jpg' })).rejects.toMatchObject({ code: 'NETWORK', status: 0 });
});

test('올려 둔 사진이 그사이 없어졌으면 사진 없는 칸을 만들지 않고 다시 고르게 한다', async () => {
  mockApi.getBoard.mockResolvedValue(board(cell()));
  await expect(uploadCell({ id: 'b', body: own, photo: null })).rejects.toMatchObject({ code: 'PHOTO_GONE', status: 400 });
  expect(mockApi.fillCell).not.toHaveBeenCalled();
  mockApi.getBoard.mockResolvedValue(board(cell({ background: 'photo', photoUrl: '/p?v=1' })));
  await uploadCell({ id: 'b', body: own, photo: null });
  expect(mockApi.fillCell).toHaveBeenCalledWith('b', 3, own);
});

test('응답을 못 받았어도 서버에 저장됐으면 올린 것이다', async () => {
  const saved = board(cell({ background: 'photo', cropX: 0.5, cropY: 0.5, photoUrl: '/p?v=new' }));
  mockApi.getBoard.mockResolvedValueOnce(board(null)).mockResolvedValueOnce(saved);
  mockApi.fillCell.mockRejectedValueOnce(new DrawingError('TIMEOUT', 0));
  await expect(uploadCell({ id: 'b', body: own, photo: 'file:///a.jpg' })).resolves.toBe(saved);
});

test('응답을 못 받았고 서버의 모습이 그대로면 실패다', async () => {
  const old = board(cell({ background: 'photo', cropX: 0.5, cropY: 0.5, photoUrl: '/p?v=old' }));
  mockApi.getBoard.mockResolvedValue(old);
  mockApi.fillCell.mockRejectedValue(new DrawingError('TIMEOUT', 0));
  await expect(uploadCell({ id: 'b', body: own, photo: 'file:///a.jpg' })).rejects.toThrow('TIMEOUT');
  mockApi.getBoard.mockResolvedValueOnce(old).mockRejectedValueOnce(new DrawingError('NETWORK', 0));
  await expect(uploadCell({ id: 'b', body: own, photo: 'file:///a.jpg' })).rejects.toThrow('TIMEOUT');
});

test('서버가 거절하면 확인하지 않고 그대로 알린다', async () => {
  mockApi.fillCell.mockRejectedValueOnce(new DrawingError('CLOSED', 409));
  await expect(uploadCell({ id: 'b', body: body(), photo: null })).rejects.toThrow('CLOSED');
  expect(mockApi.getBoard).toHaveBeenCalledTimes(1);
});
