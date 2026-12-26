import * as FileSystem from 'expo-file-system/legacy';

import { captionLines } from '@/lib/cell-caption';
import { cellRects, cellRoute, type BoardView, type CellView } from '@/lib/drawing';
import { boardClipCells, exportableCells, posterTiles, prepareBackgrounds, renderBoardPhoto, renderBoardVideo } from '@/lib/drawing-export';
import RouteRenderer from '../../modules/route-renderer/src/RouteRendererModule';

// FRD: docs/specs/frd/group-drawing.md §9 이미지와 영상 만들기
jest.mock('expo-asset', () => ({ Asset: { fromModule: () => ({ downloadAsync: async () => ({ localUri: 'file:///bg.jpg' }) }) } }));
jest.mock('expo-file-system/legacy', () => ({ cacheDirectory: 'file:///cache/', downloadAsync: jest.fn(), FileSystemSessionType: { BACKGROUND: 0, FOREGROUND: 1 } }));
jest.mock('@/lib/account', () => ({ apiBase: 'http://x', getSavedToken: jest.fn() }));
jest.mock('../../modules/route-renderer/src/RouteRendererModule', () => ({
  __esModule: true, default: { addListener: jest.fn(), renderBoardClip: jest.fn(), renderBoardPhoto: jest.fn() },
}));
const download = FileSystem.downloadAsync as jest.Mock;
const native = RouteRenderer as unknown as Record<'addListener' | 'renderBoardClip' | 'renderBoardPhoto', jest.Mock>;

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
const seat = { key: '9', name: '유진', text: '양말 짝 찾는 중' };
const photo = (slot: number) => cell(slot, { background: 'photo', photoUrl: `/p${slot}`, cropX: 0.2, cropY: 0.7 });
const filled = (c: ReturnType<typeof boardClipCells>[number]) => { if (c.seat) throw new Error('빈 자리다'); return c; };

beforeEach(() => jest.clearAllMocks());

describe('한 장의 구성', () => {
  it('기록이 있고 숨기지 않은 칸만, 올린 순서로 넣는다', () => {
    const b = board([cell(2), cell(0), cell(1, { hidden: true }), cell(3, { record: null })], 4);
    expect(exportableCells(b).map((c) => c.slot)).toEqual([0, 2]);
    expect(posterTiles(b).map((t) => t.rect)).toEqual(cellRects(2));
  });

  it('빈 자리도 칸으로 세고 맨 아래에 둔다', () => {
    const tiles = posterTiles(board([cell(1), cell(0)]), [seat]);
    expect(tiles.map((t) => t.rect)).toEqual(cellRects(3));
    expect(tiles[2]).toMatchObject({ seat });
    expect(posterTiles(board(Array.from({ length: 9 }, (_, i) => cell(i))), [seat, { ...seat, key: '10' }])).toHaveLength(10);
  });
});

describe('영상 합성에 넘기는 칸', () => {
  it('경로는 칸 너비를 1080으로 본 좌표이고 화면과 같은 식으로 만든다', () => {
    for (const n of [2, 3, 7]) {
      const tiles = posterTiles(board(Array.from({ length: n }, (_, i) => cell(i, { routeScale: 0.5 }))));
      const c = filled(boardClipCells(tiles, {})[0]);
      const height = c.height * 1080 / c.width;
      expect(c.points).toEqual(cellRoute(run, 1080, height, 0.5).flatMap((p) => [p.x, p.y]));
      expect(c.points.every((v, i) => v >= 0 && v <= (i % 2 ? height : 1080))).toBe(true);
    }
  });

  it('한 줄 글은 그 칸 크기에서 화면과 같은 줄로 나눠 넘긴다', () => {
    const caption = '비 오기 전에 얼른 뛰고 왔어요';
    const c = filled(boardClipCells(posterTiles(board([cell(0, { caption }), cell(1)])), {})[0]);
    expect(c.captionLines).toEqual(captionLines(caption, cellRoute(run, 358, c.height * 358 / c.width, 0.8)).lines);
    expect(c.captionLines.join(' ')).toBe(caption);
  });

  it('글자 값과 프리셋을 넘긴다. 옛 칸이나 모르는 값은 기본으로 본다', () => {
    const b = board([cell(0, { showPace: true, routeStyle: 'spark-particles' }), cell(1, { routeStyle: 'neon' }), cell(2, { routeStyle: 'rainbow', showTime: false })]);
    const out = boardClipCells(posterTiles(b), { 0: '/a' }).map(filled);
    expect(out.map((c) => c.preset)).toEqual(['spark-particles', 'light-runner', 'default-drawing']);
    expect(out[0]).toMatchObject({ name: '러너0', distance: '5.00', sub: '30:00 · 6\'00"', kind: 'default', backgroundPath: '/a', meters: 5000 });
    expect(out[2].sub).toBe('');
  });

  it('사진 배경은 photo로, 배경 파일이 없어도 칸을 빼지 않는다', () => {
    const out = boardClipCells(posterTiles(board([photo(0), cell(1)])), { 1: '/b' });
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({ kind: 'photo', cropX: 0.2, cropY: 0.7, backgroundPath: '' });
  });

  it('빈 자리는 이름과 문구만 넘긴다', () => {
    const out = boardClipCells(posterTiles(board([cell(0), cell(1)]), [seat]), {});
    expect(out[2]).toEqual({ ...cellRects(3)[2], seat: true, name: '유진', sub: '양말 짝 찾는 중' });
  });
});

describe('배경과 파일', () => {
  const tiles = posterTiles(board([photo(0), cell(1)]), [seat]);

  it('지워진 사진은 비운 채로 만들고, 받지 못했으면 만들지 않는다', async () => {
    download.mockResolvedValueOnce({ status: 404 });
    expect(await prepareBackgrounds('b', tiles, 'tok')).toEqual({ 1: 'file:///bg.jpg' });
    expect(download.mock.calls[0]).toEqual(['http://x/p0', 'file:///cache/board-b-0.jpg', { sessionType: 1, headers: { Authorization: 'Bearer tok' } }]);
    download.mockResolvedValueOnce({ status: 500 });
    await expect(prepareBackgrounds('b', tiles, 'tok')).rejects.toThrow('500');
    download.mockRejectedValueOnce(new Error('offline'));
    await expect(renderBoardPhoto({ boardId: 'b', tiles, token: 'tok' })).rejects.toThrow('offline');
    expect(native.renderBoardPhoto).not.toHaveBeenCalled();
  });

  it('빈 자리를 담은 것과 아닌 것은 다른 파일이고, 진행률은 내 파일 것만 듣고 끝나면 그만 듣는다', async () => {
    download.mockResolvedValue({ status: 200, uri: 'file:///p.jpg' });
    const remove = jest.fn();
    let emit: (e: { outputFileName: string; progress: number }) => void = () => {};
    native.addListener.mockImplementation((_, f) => { emit = f; return { remove }; });
    native.renderBoardClip.mockImplementation(async (o: { outputFileName: string }) => {
      emit({ outputFileName: 'other', progress: 0.9 }); emit({ outputFileName: o.outputFileName, progress: 0.5 });
      return { outputPath: `file:///${o.outputFileName}.mp4` };
    });
    const progress = jest.fn();
    const all = await renderBoardVideo({ boardId: 'b', tiles, token: 'tok' }, progress);
    const without = await renderBoardVideo({ boardId: 'b', tiles: posterTiles(board([photo(0), cell(1)])), token: 'tok' });
    expect(all).not.toBe(without);
    expect(progress.mock.calls).toEqual([[0.5]]);
    expect(remove).toHaveBeenCalledTimes(2);
  });
});
