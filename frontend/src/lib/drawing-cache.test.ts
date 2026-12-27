import AsyncStorage from '@react-native-async-storage/async-storage';

import { MAX_CACHE_CHARS, decodeBoards, decodeList, encodeBoards, encodeList, loadCachedBoard, ownerOf, saveCachedBoard, saveCachedList } from './drawing-cache';
import type { BoardView } from './drawing';
import type { BoardSummary } from './runaries';

const mockStore = new Map<string, string>();
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async (k: string) => mockStore.get(k) ?? null),
  setItem: jest.fn(async (k: string, v: string) => { mockStore.set(k, v); }),
  removeItem: jest.fn(async (k: string) => { mockStore.delete(k); }),
}));
jest.mock('@/lib/account', () => ({ getSavedToken: async () => 'token-a', request: jest.fn() }));

const summary = (id: string, startDate = '2026-12-13', name = '한강'): BoardSummary => ({
  id, name, startDate, endDate: '2026-12-19', closesAt: '2026-12-19T15:00:00Z', closed: true, filled: 1, members: 2, mine: true, thumbs: [],
});
const board = (id: string, endDate = '2026-12-26'): BoardView => ({
  id, layout: 'ROWS_4', weekStart: '2026-12-20', startDate: '2026-12-20', endDate, name: null, closesAt: '', closed: false,
  filled: 0, members: 1, slots: 1, cells: [], waiting: [], myKey: null, nextBoardId: null,
});

beforeEach(() => mockStore.clear());

describe('러너리즈 목록 저장 (FRD §1 불러오는 동안)', () => {
  const me = ownerOf('token-a');
  const page = { ongoing: [summary('a')], ended: [summary('b')], next: null };

  it('같은 계정이면 그대로 읽고, 다른 계정이거나 깨진 글이면 읽지 않는다', () => {
    const raw = encodeList(page, me);
    expect(decodeList(raw, me)).toEqual(page);
    expect(decodeList(raw, ownerOf('token-b'))).toBeNull();
    expect(decodeList(null, me)).toBeNull();
    expect(decodeList('{not json', me)).toBeNull();
    expect(raw).not.toContain('token-a');
  });

  it('너무 크면 지난 것을 뒤에서부터 빼고, 그다음부터 다시 받게 한다', () => {
    const ended = Array.from({ length: 30 }, (_, i) => summary(`e${i}`, `2026-11-${String(30 - i).padStart(2, '0')}`, 'x'.repeat(50_000)));
    const raw = encodeList({ ongoing: [], ended, next: '2026-11-01_e29' }, me);
    expect(raw.length).toBeLessThanOrEqual(MAX_CACHE_CHARS);
    const read = decodeList(raw, me)!;
    expect(read.ended).toHaveLength(10);
    expect(read.next).toBe('2026-11-21_e9');
  });

  it('실제 좌표가 들어 있던 예전 저장본은 지운다', async () => {
    mockStore.set('drawing.boards.v1', 'old');
    await saveCachedList(page);
    expect(AsyncStorage.removeItem).toHaveBeenCalledWith('drawing.boards.v1');
    expect(mockStore.has('drawing.boards.v1')).toBe(false);
  });
});

it('앱을 열 때마다 토큰을 새로 받아도 같은 계정이면 저장한 것을 그대로 쓴다', () => {
  const jwt = (sub: string, iat: number) => ['h', Buffer.from(JSON.stringify({ sub, iat })).toString('base64url'), `s${iat}`].join('.');
  expect(ownerOf(jwt('7', 1))).toBe(ownerOf(jwt('7', 2)));
  expect(ownerOf(jwt('7', 1))).not.toBe(ownerOf(jwt('8', 1)));
});

describe('모인 화면 저장', () => {
  it('최근에 연 다섯 개만 남긴다', () => {
    const raw = encodeBoards(['a', 'b', 'c', 'd', 'e', 'f'].map((id) => board(id)), 'o');
    expect(decodeBoards(raw, 'o').map((b) => b.id)).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('저장할 때는 진행 중이었어도 기간이 지났으면 끝난 것으로 읽는다', async () => {
    await saveCachedBoard(board('a'));
    expect((await loadCachedBoard('a', '2026-12-26'))?.closed).toBe(false);
    expect((await loadCachedBoard('a', '2026-12-27'))?.closed).toBe(true);
    expect(await loadCachedBoard('없음')).toBeNull();
  });
});
