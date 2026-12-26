import { FRAME, cellRects, DIVIDER, type BoardView, type CellView } from '@/lib/drawing';
import { boardClipCells, exportableCells } from '@/lib/drawing-export';

jest.mock('expo-asset', () => ({ Asset: { fromModule: jest.fn() } }));
jest.mock('expo-file-system/legacy', () => ({ cacheDirectory: 'file:///cache/', downloadAsync: jest.fn() }));
jest.mock('@/lib/account', () => ({ apiBase: 'http://x', getSavedToken: jest.fn() }));
jest.mock('../../modules/route-renderer/src/RouteRendererModule', () => ({ __esModule: true, default: { addListener: jest.fn(), renderBoardClip: jest.fn() } }));

const run = [{ latitude: 37.5, longitude: 127 }, { latitude: 37.51, longitude: 127.01 }, { latitude: 37.52, longitude: 127 }];
const cell = (slot: number, over: Partial<CellView> = {}): CellView => ({
  slot, mine: false, hidden: false, name: `러너${slot}`, background: 'default-1', cropX: null, cropY: null, photoUrl: null,
  record: { startedAt: 0, durationSeconds: 1800, distanceMeters: 5000, points: run },
  caption: '', routeScale: 0.8, showTime: true, showPace: false, routeStyle: null, ...over,
});
const board = (cells: CellView[], slots = cells.length): BoardView => ({
  id: 'b', layout: 'ROWS_4', weekStart: '2026-11-29', closesAt: '2026-12-06T15:00:00Z', closed: false,
  filled: cells.length, members: slots, slots, cells,
  startDate: '2026-11-29', endDate: '2026-12-05', name: null, waiting: null, myKey: null, nextBoardId: null,
});

describe('영상 합성에 넘기는 칸', () => {
  it('기록이 있고 숨기지 않은 칸만, 칸 번호 순서로 넣는다', () => {
    const b = board([cell(2), cell(0), cell(1, { hidden: true }), cell(3, { record: null })], 4);
    expect(exportableCells(b).map((c) => c.slot)).toEqual([0, 2]);
  });

  it('칸 자리는 앱 화면과 같은 배치를 쓴다', () => {
    const b = board([cell(0), cell(1)]);
    const rects = cellRects(2, FRAME, DIVIDER);
    const out = boardClipCells(b, { 0: '/a.jpg', 1: '/b.jpg' });
    expect(out.map((c) => [c.x, c.y, c.width, c.height])).toEqual(rects.map((r) => [r.x, r.y, r.width, r.height]));
  });

  it('경로는 상자(칸 높이 × 경로 크기) 안의 좌표이고 글자 값이 채워진다', () => {
    const [c] = boardClipCells(board([cell(0, { caption: '오늘도', routeScale: 0.5, showPace: true })]), { 0: '/a.jpg' });
    expect(c.side).toBeCloseTo(c.height * 0.5);
    expect(c.points).toHaveLength(run.length * 2);
    expect(c.points.every((v) => v >= 0 && v <= c.side)).toBe(true);
    expect(c).toMatchObject({ name: '러너0', caption: '오늘도', distance: '5.00', kind: 'default' });
    expect(c.sub).toContain('·');
  });

  it('경로 스타일을 넘기고 옛 칸이나 모르는 값은 기본으로 본다', () => {
    const b = board([cell(0, { routeStyle: 'neon' }), cell(1, { routeStyle: null }), cell(2, { routeStyle: 'rainbow' })]);
    const out = boardClipCells(b, { 0: '/a', 1: '/b', 2: '/c' });
    expect(out.map((c) => c.style)).toEqual(['neon', 'plain', 'plain']);
  });

  it('사진 배경은 photo로, 배경 파일이 없는 칸은 뺀다', () => {
    const b = board([cell(0, { background: 'photo', photoUrl: '/p', cropX: 0.2, cropY: 0.7 }), cell(1)]);
    const out = boardClipCells(b, { 0: '/p.jpg' });
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ kind: 'photo', cropX: 0.2, cropY: 0.7 });
  });
});
