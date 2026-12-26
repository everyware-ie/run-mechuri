import { inviteIdFromText, cellProgress, cellRoute, movedCrop, presetOf, routePoints, shapeOf, strokeOf, DEFAULT_STAT, DrawingError, clampRouteScale, paceSecPerKm, pathEnds, statTexts, defaultBackgroundIndex, routePath, cellRects, createBoard, errorText, fillCell, formatCellStats, getPreview, startAgain, withHidden, withoutCell, isInPeriod, CARD_RECT, canInvite, canShare, cardRects, columnsFor, thinPoints, visibleRegion,
  type BoardView } from '@/lib/drawing';

const mockRequest = jest.fn();
const mockToken = jest.fn();
jest.mock('@/lib/account', () => ({ getSavedToken: () => mockToken(), request: (...a: unknown[]) => mockRequest(...a) }));

const board = (over: Partial<BoardView>): BoardView => ({
  id: 'b', layout: 'ROWS_4', weekStart: '2026-11-29', closesAt: '2026-12-06T15:00:00Z', closed: false,
  filled: 0, members: 1, slots: 2, cells: [], startDate: '2026-11-29', endDate: '2026-12-05', name: null, waiting: null, myKey: null, nextBoardId: null, ...over,
});

describe('올릴 수 있는 기록 (FRD §2 기간)', () => {
  const period = { startDate: '2026-11-29', endDate: '2026-12-05' };

  test('기간의 첫날 0시부터 마지막 날 24시 전까지, 한국 날짜로 본다', () => {
    expect(isInPeriod('2026-11-28T15:00:00Z', period)).toBe(true); // 한국 11월 29일 0시
    expect(isInPeriod('2026-12-05T14:59:59Z', period)).toBe(true); // 한국 12월 5일 23:59:59
    expect(isInPeriod('2026-11-28T14:59:59Z', period)).toBe(false);
    expect(isInPeriod('2026-12-05T15:00:00Z', period)).toBe(false);
    expect(isInPeriod('잘못된 값', period)).toBe(false);
  });
});

describe('칸 위치', () => {
  const bottom = (rects: ReturnType<typeof cellRects>) => Math.max(...rects.map((r) => r.y + r.height));
  const inFrame = (rects: ReturnType<typeof cellRects>) => {
    for (const r of rects) {
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.y).toBeGreaterThanOrEqual(0);
      expect(r.x + r.width).toBeLessThanOrEqual(1080 + 1e-6);
      expect(r.y + r.height).toBeLessThanOrEqual(1920 + 1e-6);
    }
  };

  test('5칸까지는 한 줄 9:4이고 틀을 넘으면 높이를 줄인다', () => {
    for (const n of [1, 2, 3, 4, 5]) {
      const rects = cellRects(n);
      expect(rects).toHaveLength(n);
      expect(new Set(rects.map((r) => r.x)).size).toBe(1);
      expect(new Set(rects.map((r) => r.y)).size).toBe(n);
      inFrame(rects);
    }
    expect(cellRects(3)[0].height).toBeCloseTo(480, 6);
    expect(cellRects(3)[0].width / cellRects(3)[0].height).toBeCloseTo(9 / 4, 6);
    expect(cellRects(4)[0].height).toBeLessThan(480);
    expect(cellRects(5)[0].height).toBeCloseTo((1920 - 6 * 4) / 5, 6);
  });

  test('칸이 적어도 가운데로 모으지 않고 위에서부터 채운다', () => {
    for (const n of [1, 2, 3, 6, 8]) expect(cellRects(n)[0].y).toBe(0);
    // 2칸은 틀의 절반쯤만 쓰고 나머지는 비어 있다
    expect(bottom(cellRects(2))).toBeLessThan(1920 / 2 + 20);
  });

  test('6칸부터는 두 줄이고 칸 크기가 같고 겹치지 않는다', () => {
    for (const n of [6, 7, 8, 9, 10]) {
      const rects = cellRects(n);
      expect(rects).toHaveLength(n);
      expect(new Set(rects.map((r) => r.x)).size).toBe(2);
      expect(new Set(rects.map((r) => r.y)).size).toBe(Math.ceil(n / 2));
      for (const r of rects) {
        expect(r.width).toBeCloseTo(537, 6);
        expect(r.height).toBeCloseTo(379.2, 6);
        expect(r.width / r.height).toBeCloseTo(1.416, 2);
      }
      inFrame(rects);
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
        const a = rects[i], b = rects[j];
        const apart = a.x + a.width <= b.x + 1e-6 || b.x + b.width <= a.x + 1e-6
          || a.y + a.height <= b.y + 1e-6 || b.y + b.height <= a.y + 1e-6;
        expect(apart).toBe(true);
      }
    }
  });

  test('10칸은 틀을 꽉 채운다', () => {
    expect(bottom(cellRects(10))).toBeCloseTo(1920, 6);
  });

  test('홀수 칸이면 마지막 줄은 왼쪽 칸만 있다', () => {
    const rects = cellRects(7);
    expect(rects[6].x).toBe(0);
    expect(rects[6].y).toBeGreaterThan(rects[4].y);
  });

  test('칸 수는 1에서 10 사이로 맞추고 열 수는 5칸에서 바뀐다', () => {
    expect(cellRects(0)).toHaveLength(1);
    expect(cellRects(99)).toHaveLength(10);
    expect(columnsFor(5)).toBe(1);
    expect(columnsFor(6)).toBe(2);
  });
});

describe('판 화면의 칸', () => {
  test('칸 수와 상관없이 항상 한 줄 9:4로 쌓는다', () => {
    for (const n of [2, 6, 10]) {
      const rects = cardRects(n, 24);
      expect(rects).toHaveLength(n);
      for (const [i, r] of rects.entries()) {
        expect(r.x).toBe(0);
        expect(r.width).toBe(1080);
        expect(r.height).toBe(480);
        expect(r.y).toBe(i * (480 + 24));
      }
    }
    expect(CARD_RECT.width / CARD_RECT.height).toBeCloseTo(9 / 4, 6);
  });
});

describe('보일 부분', () => {
  const photo = { width: 4000, height: 3000 };
  const strip = cellRects(4)[0];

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

  test('칸이 사진보다 작으면 칸 크기만큼만 보인다', () => {
    const r = visibleRegion(photo, strip, 0.5, 0.5);
    expect(r.height).toBeLessThan(photo.height);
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
  test('2칸 이상 채워지면 이미지를 만들 수 있다', () => {
    expect(canShare(board({ filled: 0 }))).toBe(false);
    expect(canShare(board({ filled: 1 }))).toBe(false);
    expect(canShare(board({ filled: 2 }))).toBe(true);
    // 숨긴 러닝은 영상에 들어가지 않는다
    expect(canShare(board({ filled: 2, cells: [{ slot: 1, hidden: true }] as never }))).toBe(false);
  });
  test('초대는 마감 전이고 10명이 안 찼을 때만 보낸다', () => {
    expect(canInvite(board({ members: 3 }))).toBe(true);
    expect(canInvite(board({ members: 10 }))).toBe(false);
    expect(canInvite(board({ members: 3, closed: true }))).toBe(false);
  });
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
    await expect(createBoard({ name: '', startDate: '2026-12-20', endDate: '2026-12-26' })).resolves.toEqual({ id: 'b1' });
    expect(mockRequest).toHaveBeenCalledWith('/boards', expect.objectContaining({ method: 'POST', token: 'tok' }));
    expect(JSON.parse(mockRequest.mock.calls[0][1].body)).toEqual({ layout: 'ROWS_4', name: '', startDate: '2026-12-20', endDate: '2026-12-26' });
  });

  test('초대 미리보기는 로그인하지 않아도 부른다', async () => {
    mockToken.mockResolvedValue(null);
    mockRequest.mockResolvedValue({ ok: true, status: 200, json: async () => ({ inviter: '민준' }) });
    await expect(getPreview('b1')).resolves.toEqual({ inviter: '민준' });
    expect(mockRequest.mock.calls[0][1].token).toBeUndefined();
  });

  test('저장된 로그인이 만료됐으면 초대 미리보기를 로그인 없이 다시 부른다', async () => {
    mockRequest.mockResolvedValueOnce({ ok: false, status: 401, json: async () => ({}) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ inviter: '민준' }) });
    await expect(getPreview('b1')).resolves.toEqual({ inviter: '민준' });
    expect(mockRequest.mock.calls.map((c) => c[1].token)).toEqual(['tok', undefined]);
  });

  test('한 번 더는 내가 시작했는지, 친구가 먼저 시작했는지 알려 준다', async () => {
    const next = { name: '한강 러너들', startDate: '2026-12-20', endDate: '2026-12-26' };
    mockRequest.mockResolvedValueOnce({ ok: true, status: 201, json: async () => ({ id: 'n' }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ id: 'n' }) });
    await expect(startAgain('b1', next)).resolves.toEqual({ board: { id: 'n' }, created: true });
    await expect(startAgain('b1', next)).resolves.toEqual({ board: { id: 'n' }, created: false });
    expect(mockRequest).toHaveBeenCalledWith('/boards/b1/again', expect.objectContaining({ method: 'POST' }));
  });

  test('서버가 준 오류 코드를 문구로 바꾼다', async () => {
    mockRequest.mockResolvedValue({ ok: false, status: 409, json: async () => ({ error: 'FULL' }) });
    const err = await fillCell('b1', 0, {} as never).catch((e) => e);
    expect(err).toBeInstanceOf(DrawingError);
    expect(err.code).toBe('FULL');
    expect(errorText(err)).toBe('자리가 모두 찼어요. 최대 10명까지예요');
    expect(errorText(new Error('x'))).toBe('잠시 뒤에 다시 시도해 주세요');
  });

  test('로그인하지 않았으면 서버를 부르지 않는다', async () => {
    mockToken.mockResolvedValue(null);
    await expect(createBoard({ name: '', startDate: '2026-12-20', endDate: '2026-12-26' })).rejects.toMatchObject({ code: 'NO_LOGIN' });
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

describe('칸에 보이는 것', () => {
  const record = { startedAt: 0, durationSeconds: 1700, distanceMeters: 5230, points: [] };

  test('기본은 글 없음, 경로 크기 0.8, 시간만 켠다', () => {
    expect(DEFAULT_STAT).toEqual({ caption: '', routeScale: 0.8, showTime: true, showPace: false, routeStyle: 'default-drawing' });
  });

  test('경로 크기는 0.5에서 1 사이로 맞춘다', () => {
    expect(clampRouteScale(0.1)).toBe(0.5);
    expect(clampRouteScale(0.7)).toBe(0.7);
    expect(clampRouteScale(3)).toBe(1);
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

  test('경로의 처음과 끝 점을 찾는다', () => {
    expect(pathEnds('M10 20 L30 40 L50.5 60.5')).toEqual({ start: { x: 10, y: 20 }, end: { x: 50.5, y: 60.5 } });
    expect(pathEnds('')).toBeNull();
  });
});

describe('합동 그리기 기본 배경 에셋', () => {
  // 서버는 default-1~6만 받는다(DrawingService). 순서와 개수가 어긋나면 칸이 빈 배경으로 보인다
  it('서버가 받는 default-1~6과 같은 순서로 6장이 있다', () => {
    const { DRAWING_BACKGROUNDS } = require('@/constants/drawing-backgrounds');
    expect(DRAWING_BACKGROUNDS.map((b: { id: string }) => b.id)).toEqual([1, 2, 3, 4, 5, 6].map((n) => `default-${n}`));
    for (const bg of DRAWING_BACKGROUNDS) expect(bg.image).toBeDefined();
  });
});

describe('영상에서 경로가 그려지는 방식', () => {
  it('동시에는 모든 칸이 같은 비율로 그려진다', () => {
    for (let i = 0; i < 4; i++) expect(cellProgress('together', i, 4, 0.5)).toBe(0.5);
  });

  it('차례로는 앞 칸이 끝나야 다음 칸이 시작한다', () => {
    // 4칸이면 한 칸이 전체의 1/4을 쓴다
    expect(cellProgress('sequence', 0, 4, 0.125)).toBeCloseTo(0.5);
    expect(cellProgress('sequence', 1, 4, 0.125)).toBe(0);
    expect(cellProgress('sequence', 0, 4, 0.25)).toBe(1);
    expect(cellProgress('sequence', 1, 4, 0.375)).toBeCloseTo(0.5);
    expect(cellProgress('sequence', 3, 4, 1)).toBe(1);
  });

  it('범위를 벗어난 시간과 한 칸짜리는 그대로 맞춘다', () => {
    expect(cellProgress('sequence', 0, 1, 0.4)).toBe(0.4);
    expect(cellProgress('together', 0, 3, -1)).toBe(0);
    expect(cellProgress('together', 0, 3, 2)).toBe(1);
  });

  it('경로 좌표는 SVG 경로와 같은 점들이다', () => {
    const run = [{ latitude: 37.5, longitude: 127 }, { latitude: 37.51, longitude: 127.01 }, { latitude: 37.52, longitude: 127 }];
    const points = routePoints(run, 200, 200);
    expect(points).toHaveLength(3);
    const path = routePath(run, 200, 200);
    expect(path.startsWith(`M${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`)).toBe(true);
    expect(routePoints([run[0]], 100, 100)).toEqual([]);
  });
});

describe('경로 프리셋 (FRD §5)', () => {
  it('1.1.0까지 올린 값과 모르는 값을 프리셋으로 바꾼다', () => {
    expect(['plain', 'neon', 'dash'].map(presetOf)).toEqual(['default-drawing', 'light-runner', 'trace']);
    expect(presetOf('footprint-glow')).toBe('footprint-glow');
    expect(presetOf('quail-runner')).toBe('quail-runner');
    expect([null, undefined, '나중에 생긴 것'].map(presetOf)).toEqual(['default-drawing', 'default-drawing', 'default-drawing']);
  });

  it('작은 그림에서는 빛이 있는 프리셋만 빛나는 선이다', () => {
    expect(['plain', 'dash', 'trace'].map(strokeOf)).toEqual(['plain', 'plain', 'plain']);
    expect(['neon', 'segment-lighting', 'footprint-glow'].map(strokeOf)).toEqual(['neon', 'neon', 'neon']);
  });
});

describe('올리는 경로 (FRD §5)', () => {
  const run = [{ latitude: 37.5, longitude: 127 }, { latitude: 37.51, longitude: 127.02 }, { latitude: 37.52, longitude: 127 }];

  it('실제 위치를 빼고 모양만 남긴다. 그려 보면 같은 그림이다', () => {
    const shape = shapeOf(run);
    for (const p of shape) {
      expect(Math.abs(p.latitude)).toBeLessThan(0.011);
      expect(Math.abs(p.longitude)).toBeLessThan(0.011);
    }
    const before = routePoints(run, 300, 300), after = routePoints(shape, 300, 300);
    after.forEach((p, i) => {
      expect(p.x).toBeCloseTo(before[i].x, 0);
      expect(p.y).toBeCloseTo(before[i].y, 0);
    });
    expect(shapeOf([])).toEqual([]);
  });

  it('세로로 긴 화면에서는 너비에 맞춰 넘치지 않는다', () => {
    const points = cellRoute(shapeOf(run), 360, 600, 1);
    const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...xs)).toBeLessThanOrEqual(360);
    expect((Math.min(...ys) + Math.max(...ys)) / 2).toBeCloseTo(300);
  });

  it('칸 가운데에 놓고, 크기를 키우면 칸 높이까지 커진다', () => {
    for (const scale of [0.5, 0.8, 1]) {
      const points = cellRoute(shapeOf(run), 360, 160, scale);
      const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
      expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(180);
      expect((Math.min(...ys) + Math.max(...ys)) / 2).toBeCloseTo(80);
      expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(160 * scale * 0.94);
    }
  });
});

describe('사진 옮기기 (FRD §5)', () => {
  const photo = { width: 1200, height: 1600 };

  it('끈 만큼 옮기고, 사진 밖은 보이지 않는다', () => {
    const moved = movedCrop(photo, CARD_RECT, { x: 0.5, y: 0.5 }, 0, -120);
    expect(moved.y).toBeGreaterThan(0.5);
    const end = movedCrop(photo, CARD_RECT, moved, 0, -99_999);
    const shown = visibleRegion(photo, CARD_RECT, end.x, end.y);
    expect(shown.y + shown.height).toBeCloseTo(photo.height);
    // 끝까지 간 뒤 반대로 끌면 바로 따라온다
    expect(movedCrop(photo, CARD_RECT, end, 0, 30).y).toBeLessThan(end.y);
  });
});

describe('붙여 넣은 초대에서 판 찾기', () => {
  const id = '8b2ac57e-f764-497d-b432-6f1ff7bbb933';

  it('공유 글 전체, 링크, id만 있어도 찾는다', () => {
    expect(inviteIdFromText(`Runary 함께 그리기에 참여해 주세요\nfrontend://drawing/invite/${id}`)).toBe(id);
    expect(inviteIdFromText(`frontend://drawing/invite/${id}`)).toBe(id);
    expect(inviteIdFromText(`runary://drawing/invite/${id}`)).toBe(id);
    expect(inviteIdFromText(`https://example.com/invite/${id}?x=1`)).toBe(id);
    expect(inviteIdFromText(`  ${id}  `)).toBe(id);
  });

  it('대문자로 와도 소문자로 돌려준다', () => {
    expect(inviteIdFromText(id.toUpperCase())).toBe(id);
  });

  it('판 id가 없는 글은 null이다', () => {
    expect(inviteIdFromText('')).toBeNull();
    expect(inviteIdFromText('초대 링크 좀 보내줘')).toBeNull();
    expect(inviteIdFromText('8b2ac57e-f764-497d-b432')).toBeNull();
  });
});

describe('바꾼 모습을 먼저 보인다 (FRD §7, §10)', () => {
  const b = board({ filled: 2, cells: [{ slot: 1, mine: true }, { slot: 2, name: '민준', record: {}, cheers: [{}] }] as never });
  it('내리면 칸과 올린 수가 줄고, 숨기면 이름과 러닝이 사라진다', () => {
    expect(withoutCell(b, 1)).toMatchObject({ filled: 1, cells: [{ slot: 2 }] });
    expect(withHidden(b, 2).cells[1]).toMatchObject({ slot: 2, hidden: true, name: null, record: null, cheers: [] });
    expect(withHidden(b, 2).cells[0]).toBe(b.cells[0]);
  });
});
