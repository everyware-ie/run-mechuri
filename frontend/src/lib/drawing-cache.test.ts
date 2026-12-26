import { MAX_CACHE_CHARS, decodeCache, encodeCache, hasRoutes, ownerOf, weekKey } from './drawing-cache';
import type { BoardView, CellView } from './drawing';

jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: jest.fn(), setItem: jest.fn() }));
jest.mock('@/lib/account', () => ({ getSavedToken: jest.fn(), request: jest.fn() }));

// 2026-12-16(수). 그 주 일요일은 12-13
const NOW = new Date(2026, 11, 16, 10, 0);
const NEXT_WEEK = new Date(2026, 11, 20, 0, 5);

const cell = (slot: number, points = 2): CellView => ({
  slot, mine: slot === 0, hidden: false, name: '지응', background: 'default-1', cropX: null, cropY: null, photoUrl: null,
  record: { startedAt: 0, durationSeconds: 1700, distanceMeters: 5230,
    points: Array.from({ length: points }, (_, i) => ({ latitude: 37.5 + i * 1e-5, longitude: 127 + i * 1e-5 })) },
  caption: null, routeScale: 0.8, showTime: true, showPace: false, routeStyle: 'plain',
});
const board = (id: string, weekStart = '2026-12-13', cells: CellView[] = [cell(0)]): BoardView => ({
  id, layout: 'ROWS_4', weekStart, closesAt: '2026-12-19T15:00:00Z', closed: false,
  filled: cells.length, members: cells.length, slots: cells.length + 1, cells,
});

describe('함께 그리기 목록 저장 (FRD §1 불러오는 동안)', () => {
  const me = ownerOf('token-a');

  it('이번 주 일요일을 키로 쓴다', () => {
    expect(weekKey(NOW)).toBe('2026-12-13');
    expect(weekKey(NEXT_WEEK)).toBe('2026-12-20');
  });

  it('저장한 목록을 같은 계정, 같은 주에 그대로 읽는다', () => {
    const raw = encodeCache([board('a'), board('b')], me, NOW);
    expect(decodeCache(raw, me, NOW)?.map((b) => b.id)).toEqual(['a', 'b']);
  });

  it('다른 계정(토큰이 바뀜)이면 읽지 않는다', () => {
    const raw = encodeCache([board('a')], me, NOW);
    expect(decodeCache(raw, ownerOf('token-b'), NOW)).toBeNull();
  });

  it('토큰 자체는 저장하지 않는다', () => {
    expect(encodeCache([board('a')], me, NOW)).not.toContain('token-a');
  });

  it('주가 바뀌면 읽지 않고, 지난 주 것은 처음부터 저장하지 않는다', () => {
    const raw = encodeCache([board('a'), board('old', '2026-12-06')], me, NOW);
    expect(decodeCache(raw, me, NOW)?.map((b) => b.id)).toEqual(['a']);
    expect(decodeCache(raw, me, NEXT_WEEK)).toBeNull();
  });

  it('깨진 글이나 빈 값은 무시한다', () => {
    expect(decodeCache(null, me, NOW)).toBeNull();
    expect(decodeCache('{not json', me, NOW)).toBeNull();
  });

  it('너무 크면 경로 좌표를 빼고 저장하고, 그때는 함께 그리기 화면에 쓰지 않는다', () => {
    const big = board('big', '2026-12-13', Array.from({ length: 10 }, (_, i) => cell(i, 3000)));
    const raw = encodeCache([big], me, NOW);
    expect(raw.length).toBeLessThanOrEqual(MAX_CACHE_CHARS);
    const read = decodeCache(raw, me, NOW)![0];
    expect(read.cells[0].record?.distanceMeters).toBe(5230);
    expect(hasRoutes(read)).toBe(false);
    expect(hasRoutes(board('small'))).toBe(true);
  });
});
