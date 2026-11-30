import { DEFAULT_STAT, STAT_SIZES, STAT_STYLES, DrawingError, paceSecPerKm, sizeScale, statTexts, defaultBackgroundIndex, routePath, cellRects, createBoard, errorText, fillCell, formatCellStats, isThisWeek, primaryAction, remainingText, thinPoints, visibleRegion,
  weekStartOf, type BoardView } from '@/lib/drawing';

const mockRequest = jest.fn();
const mockToken = jest.fn();
jest.mock('@/lib/account', () => ({ getSavedToken: () => mockToken(), request: (...a: unknown[]) => mockRequest(...a) }));

const board = (over: Partial<BoardView>): BoardView => ({
  id: 'b', layout: 'GRID_2X2', weekStart: '2026-11-29', closesAt: '2026-12-06T15:00:00Z', closed: false,
  filled: 0, locked: false, cells: [], ...over,
});

describe('주 계산', () => {
  const sunday = new Date(2026, 10, 29, 9, 0);
  const saturday = new Date(2026, 11, 5, 23, 59);

  test('일요일에 시작해 토요일에 끝난다', () => {
    expect(weekStartOf(saturday)).toEqual(new Date(2026, 10, 29));
    expect(isThisWeek(new Date(2026, 10, 29, 0, 0).toISOString(), saturday)).toBe(true);
    expect(isThisWeek(new Date(2026, 11, 5, 23, 59).toISOString(), sunday)).toBe(true);
  });

  test('지난주 토요일과 다음 주 일요일은 이번 주가 아니다', () => {
    expect(isThisWeek(new Date(2026, 10, 28, 23, 59).toISOString(), sunday)).toBe(false);
    expect(isThisWeek(new Date(2026, 11, 6, 0, 0).toISOString(), sunday)).toBe(false);
    expect(isThisWeek('잘못된 값', sunday)).toBe(false);
  });
});

describe('칸 위치', () => {
  test.each([
    ['GRID_2X2', 2, 2],
    ['ROWS_4', 1, 4],
  ] as const)('%s는 %i열 %i행이고 틀을 벗어나지 않는다', (layout, cols, rows) => {
    const rects = cellRects(layout);
    expect(rects).toHaveLength(4);
    expect(new Set(rects.map((r) => r.x)).size).toBe(cols);
    expect(new Set(rects.map((r) => r.y)).size).toBe(rows);
    for (const r of rects) {
      expect(r.x + r.width).toBeLessThanOrEqual(1080 + 1e-6);
      expect(r.y + r.height).toBeLessThanOrEqual(1920 + 1e-6);
    }
  });
});

describe('보일 부분', () => {
  const photo = { width: 4000, height: 3000 };
  const strip = cellRects('ROWS_4')[0];

  test('사진 밖으로 나가지 않는다', () => {
    const left = visibleRegion(photo, strip, 0, 0.5);
    expect(left.x).toBe(0);
    const right = visibleRegion(photo, strip, 1, 0.5);
    expect(right.x + right.width).toBeCloseTo(4000);
  });

  test('중심점을 가운데에 둔다', () => {
    const r = visibleRegion(photo, strip, 0.5, 0.5);
    expect(r.x + r.width / 2).toBeCloseTo(2000);
    expect(r.y + r.height / 2).toBeCloseTo(1500);
  });

  test('칸이 작을수록 보이는 부분도 작다', () => {
    const grid = visibleRegion(photo, cellRects('GRID_2X2')[0], 0.5, 0.5);
    const rows = visibleRegion(photo, strip, 0.5, 0.5);
    expect(rows.height).toBeLessThan(grid.height);
  });
});

test('경로를 줄여도 처음과 끝은 남는다', () => {
  const points = Array.from({ length: 5000 }, (_, i) => i);
  const thin = thinPoints(points, 400);
  expect(thin).toHaveLength(400);
  expect(thin[0]).toBe(0);
  expect(thin[399]).toBe(4999);
  expect(thinPoints([1, 2, 3], 400)).toEqual([1, 2, 3]);
});

describe('아래 버튼', () => {
  test('다 차기 전에는 초대, 다 차면 영상 만들기', () => {
    expect(primaryAction(board({ filled: 2 }))).toBe('invite');
    expect(primaryAction(board({ filled: 4, locked: true }))).toBe('video');
  });
  test('마감된 판은 채워진 칸이 있어야 영상을 만든다', () => {
    expect(primaryAction(board({ closed: true, filled: 2 }))).toBe('video');
    expect(primaryAction(board({ closed: true, filled: 0 }))).toBe('none');
  });
});

test('남은 시간 문구', () => {
  const now = Date.parse('2026-12-01T00:00:00Z');
  expect(remainingText('2026-12-03T05:00:00Z', now)).toBe('2일 5시간 남음');
  expect(remainingText('2026-12-01T03:00:00Z', now)).toBe('3시간 남음');
  expect(remainingText('2026-12-01T00:20:00Z', now)).toBe('20분 남음');
  expect(remainingText('2026-11-30T00:00:00Z', now)).toBe('마감');
});

test('거리와 시간 표시', () => {
  expect(formatCellStats(5230, 1700)).toEqual({ distance: '5.23km', time: '28:20' });
  expect(formatCellStats(10000, 3725).time).toBe('1:02:05');
});

describe('서버 호출', () => {
  beforeEach(() => {
    mockRequest.mockReset();
    mockToken.mockReset().mockResolvedValue('tok');
  });

  test('토큰을 붙여 보내고 본문을 돌려 준다', async () => {
    mockRequest.mockResolvedValue({ ok: true, status: 201, json: async () => ({ id: 'b1' }) });
    await expect(createBoard('ROWS_4')).resolves.toEqual({ id: 'b1' });
    expect(mockRequest).toHaveBeenCalledWith('/boards', expect.objectContaining({ method: 'POST', token: 'tok' }));
  });

  test('서버가 준 오류 코드를 문구로 바꾼다', async () => {
    mockRequest.mockResolvedValue({ ok: false, status: 409, json: async () => ({ error: 'LOCKED' }) });
    const err = await fillCell('b1', 0, {} as never).catch((e) => e);
    expect(err).toBeInstanceOf(DrawingError);
    expect(err.code).toBe('LOCKED');
    expect(errorText(err)).toBe('4칸이 다 차서 기록을 바꿀 수 없어요');
    expect(errorText(new Error('x'))).toBe('잠시 뒤에 다시 시도해 주세요');
  });

  test('로그인하지 않았으면 서버를 부르지 않는다', async () => {
    mockToken.mockResolvedValue(null);
    await expect(createBoard('GRID_2X2')).rejects.toMatchObject({ code: 'NO_LOGIN' });
    expect(mockRequest).not.toHaveBeenCalled();
  });
});

describe('경로 그리기', () => {
  const run = [
    { latitude: 37.5, longitude: 127.0 },
    { latitude: 37.51, longitude: 127.0 },
    { latitude: 37.51, longitude: 127.01 },
  ];

  test('칸 안에 들어가고 위쪽이 북쪽이다', () => {
    const path = routePath(run, 200, 200);
    const nums = (path.match(/-?\d+\.\d/g) ?? []).map(Number);
    for (const n of nums) {
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThanOrEqual(200);
    }
    // 시작(남쪽)이 끝 근처(북쪽)보다 아래에 있다
    expect(path.startsWith('M')).toBe(true);
    const [, y0] = path.split(' L')[0].slice(1).split(' ').map(Number);
    const [, y1] = path.split(' L')[1].split(' ').map(Number);
    expect(y0).toBeGreaterThan(y1);
  });

  test('점이 모자라면 그리지 않는다', () => {
    expect(routePath([run[0]], 100, 100)).toBe('');
  });

  test('기본 배경 번호를 앱 이미지 순서로 바꾼다', () => {
    expect(defaultBackgroundIndex('default-1')).toBe(0);
    expect(defaultBackgroundIndex('default-6')).toBe(5);
    expect(defaultBackgroundIndex('photo')).toBe(-1);
    expect(defaultBackgroundIndex(null)).toBe(-1);
  });
});

describe('칸 러닝 데이터', () => {
  const record = { startedAt: 0, durationSeconds: 1700, distanceMeters: 5230, points: [] };

  test('기본은 쌓기, 보통, 시간만 켠다', () => {
    expect(DEFAULT_STAT).toEqual({ statStyle: 'STACK', statSize: 'MEDIUM', showTime: true, showPace: false });
  });

  test('모양은 네 가지, 크기는 세 단계다', () => {
    expect(STAT_STYLES.map((s) => s.id)).toEqual(['STACK', 'ROW', 'BAR', 'FOCUS']);
    expect(STAT_SIZES.map((s) => s.scale)).toEqual([0.85, 1, 1.25]);
    expect(sizeScale('LARGE')).toBe(1.25);
    expect(sizeScale(null)).toBe(1);
  });

  test('이름과 거리는 항상, 시간과 페이스는 켰을 때만 나온다', () => {
    expect(statTexts(record, '지응', { showTime: false, showPace: false }))
      .toEqual({ name: '지응', distance: '5.23km', time: null, pace: null });
    expect(statTexts(record, '지응', { showTime: true, showPace: true }))
      .toEqual({ name: '지응', distance: '5.23km', time: '28:20', pace: `5'25"` });
  });

  test('페이스를 낼 수 없으면 -로 보인다', () => {
    expect(paceSecPerKm(0, 100)).toBeNull();
    expect(statTexts({ ...record, distanceMeters: 0 }, '지응', { showTime: true, showPace: true }).pace).toBe('-');
  });
});

describe('합동 그리기 기본 배경 에셋', () => {
  // 서버는 default-1~6만 받는다(DrawingService). 순서와 개수가 어긋나면 칸이 빈 배경으로 보인다
  it('서버가 받는 default-1~6과 같은 순서로 6장이 있고 배치마다 따로 자른 두 벌이 있다', () => {
    const { DRAWING_BACKGROUNDS, drawingBackgroundSource } = require('@/constants/drawing-backgrounds');
    expect(DRAWING_BACKGROUNDS.map((b: { id: string }) => b.id)).toEqual([1, 2, 3, 4, 5, 6].map((n) => `default-${n}`));
    for (const bg of DRAWING_BACKGROUNDS) {
      expect(drawingBackgroundSource(bg, 'ROWS_4')).toBe(bg.wide);
      expect(drawingBackgroundSource(bg, 'GRID_2X2')).toBe(bg.portrait);
      expect(bg.wide).not.toBe(bg.portrait);
    }
  });
});
