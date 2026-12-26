import type * as Module from './pending-delete';

// FRD: group-drawing §1 지난 러너리즈 (삭제와 되돌리기)
const mockStore = new Map<string, string>();
const mockDeleteResult = jest.fn(async (_id: string) => {});
const mockRemoveFromList = jest.fn(async (_id: string) => {});
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: async (k: string) => mockStore.get(k) ?? null,
  setItem: async (k: string, v: string) => { mockStore.set(k, v); },
  removeItem: async (k: string) => { mockStore.delete(k); },
}));
jest.mock('@/lib/results-store', () => ({ deleteResult: (id: string) => mockDeleteResult(id) }));
let mockToken: string | null = 'A';
jest.mock('@/lib/account', () => ({ getSavedToken: async () => mockToken }));
jest.mock('@/lib/drawing-cache', () => ({ ownerOf: (t: string) => t }));
jest.mock('@/lib/drawing', () => {
  class DrawingError extends Error {
    code: string;
    constructor(mockCode: string) { super(mockCode); this.code = mockCode; }
  }
  return { DrawingError, removeFromList: (id: string) => mockRemoveFromList(id) };
});

const KEY = 'drawing.pendingDelete.v1';
const v = (id: string) => ({ kind: 'video' as const, id });
const b = (id: string) => ({ kind: 'board' as const, id });
const settle = () => new Promise((r) => setTimeout(r, 0));
let m: typeof Module;
const error = (code: string) => new (jest.requireMock('@/lib/drawing').DrawingError)(code);

beforeEach(() => {
  jest.resetModules(); mockStore.clear(); mockToken = 'A';
  mockDeleteResult.mockReset().mockResolvedValue(undefined);
  mockRemoveFromList.mockReset().mockResolvedValue(undefined);
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  m = require('./pending-delete');
});

it('목록에서는 바로 빼고, 시간이 지난 뒤에야 실제로 지운다', async () => {
  m.requestDelete([v('1'), b('2')]);
  expect([...m.deleteState().gone]).toEqual(['video:1', 'board:2']);
  await settle();
  expect(mockDeleteResult).not.toHaveBeenCalled();
  expect(JSON.parse(mockStore.get(KEY)!)).toHaveLength(2);
  await m.commitDelete(m.deleteState().pending!.key);
  expect(mockDeleteResult).toHaveBeenCalledWith('1');
  expect(mockRemoveFromList).toHaveBeenCalledWith('2');
  expect(m.deleteState().pending).toBeNull();
  expect(mockStore.has(KEY)).toBe(false);
});

it('되돌리면 같은 자리로 돌아오고 지우지 않는다', async () => {
  m.requestDelete([v('1')]);
  const { key } = m.deleteState().pending!;
  m.undoDelete();
  await m.commitDelete(key);
  expect(m.deleteState().gone.size).toBe(0);
  expect(mockDeleteResult).not.toHaveBeenCalled();
  expect(mockStore.has(KEY)).toBe(false);
});

it('다른 것을 또 삭제하면 앞의 것은 그때 지우고, 앞의 토스트가 닫혀도 새것은 지우지 않는다', async () => {
  m.requestDelete([v('1')]);
  const first = m.deleteState().pending!.key;
  m.requestDelete([v('2')]);
  await settle();
  expect(mockDeleteResult.mock.calls).toEqual([['1']]);
  await m.commitDelete(first);
  expect(mockDeleteResult.mock.calls).toEqual([['1']]);
  expect(JSON.parse(mockStore.get(KEY)!)).toEqual([v('2')]);
});

it('서버에서 지우지 못한 것만 목록에 되돌리고, 다시 시도할 수 있다', async () => {
  mockRemoveFromList.mockRejectedValueOnce(new Error('offline'));
  m.requestDelete([v('1'), b('2'), b('3')]);
  await m.commitDelete();
  expect(m.deleteState().failed?.items).toEqual([b('2')]);
  expect([...m.deleteState().gone]).toEqual(['video:1', 'board:3']);
  m.retryDelete();
  await settle();
  expect(mockRemoveFromList.mock.calls).toEqual([['2'], ['3'], ['2']]);
  expect(m.deleteState().failed).toBeNull();
  expect(m.deleteState().gone.has('board:2')).toBe(true);
});

it('이미 없어진 것은 지운 것으로 본다', async () => {
  mockRemoveFromList.mockRejectedValueOnce(error('NO_BOARD'));
  m.requestDelete([b('2')]);
  await m.commitDelete();
  expect(m.deleteState().failed).toBeNull();
});

it('못 지우고 꺼졌으면 다음에 열 때 마저 지운다', async () => {
  mockStore.set(KEY, JSON.stringify([v('1'), b('2'), { kind: '이상한 것', id: 3 }]));
  await m.finishStoredDeletes();
  expect(mockDeleteResult).toHaveBeenCalledWith('1');
  expect(mockRemoveFromList).toHaveBeenCalledWith('2');
  expect(mockStore.has(KEY)).toBe(false);
  mockStore.set(KEY, '깨진 글');
  await expect(m.finishStoredDeletes()).resolves.toBeUndefined();
});

it('지운 것에 초대로 다시 들어가면 목록에 다시 보이고 지우지 않는다', async () => {
  m.requestDelete([b('2'), v('1')]);
  m.keepBoard('2');
  expect([...m.deleteState().gone]).toEqual(['video:1']);
  await m.commitDelete();
  expect(mockRemoveFromList).not.toHaveBeenCalled();
  expect(mockDeleteResult).toHaveBeenCalledWith('1');
});

it('삭제하고 바로 꺼진 뒤 다른 계정으로 들어와도, 처음 계정으로 돌아오면 지운다', async () => {
  mockStore.set(KEY, JSON.stringify([{ ...b('2'), owner: 'A' }, v('1')]));
  mockToken = 'B';
  await m.finishStoredDeletes();
  expect(mockDeleteResult).toHaveBeenCalledWith('1');
  expect(mockRemoveFromList).not.toHaveBeenCalled();
  expect(m.deleteState().gone.has('board:2')).toBe(false);
  m.requestDelete([b('9')]);
  await m.commitDelete();
  expect(JSON.parse(mockStore.get(KEY)!)).toEqual([{ ...b('2'), owner: 'A' }]);
  mockToken = 'A';
  await m.finishStoredDeletes();
  expect(mockRemoveFromList).toHaveBeenLastCalledWith('2');
  expect(mockStore.has(KEY)).toBe(false);
});

it('로그아웃하면 기다리던 삭제를 그 계정으로 보내고, 다음 계정의 목록에서는 빼지 않는다', async () => {
  m.requestDelete([b('2'), v('1')]);
  await m.leaveDeletes();
  expect(mockRemoveFromList).toHaveBeenCalledWith('2');
  expect([...m.deleteState().gone]).toEqual(['video:1']);
  expect(mockStore.has(KEY)).toBe(false);
});

it('로그아웃할 때 연결이 없으면 적어 두었다가 다시 로그인했을 때 지운다', async () => {
  mockRemoveFromList.mockRejectedValueOnce(new Error('offline'));
  m.requestDelete([b('2')]);
  await m.leaveDeletes();
  expect(m.deleteState().failed).toBeNull();
  expect(JSON.parse(mockStore.get(KEY)!)).toEqual([{ ...b('2'), owner: 'A' }]);
  await m.finishStoredDeletes();
  expect(mockRemoveFromList).toHaveBeenCalledTimes(2);
  expect(mockStore.has(KEY)).toBe(false);
});
