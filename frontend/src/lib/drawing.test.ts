import { inviteLink, inviteIdFromText, boardAction, boardDots, boardSummary, boardTitle, sortBoards, nextSlot, cellProgress, routePoints, DEFAULT_STAT, DrawingError, clampRouteScale, paceSecPerKm, pathEnds, statTexts, defaultBackgroundIndex, routePath, cellRects, createBoard, errorText, fillCell, formatCellStats, isThisWeek, CARD_RECT, canInvite, canShare, cardRects, columnsFor, remainingText, thinPoints, visibleRegion,
  weekStartOf, type BoardView } from '@/lib/drawing';

const mockRequest = jest.fn();
const mockToken = jest.fn();
jest.mock('@/lib/account', () => ({ getSavedToken: () => mockToken(), request: (...a: unknown[]) => mockRequest(...a) }));

const board = (over: Partial<BoardView>): BoardView => ({
  id: 'b', layout: 'ROWS_4', weekStart: '2026-11-29', closesAt: '2026-12-06T15:00:00Z', closed: false,
  filled: 0, members: 1, slots: 2, cells: [], ...over,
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
  });
  test('초대는 마감 전이고 10명이 안 찼을 때만 보낸다', () => {
    expect(canInvite(board({ members: 3 }))).toBe(true);
    expect(canInvite(board({ members: 10 }))).toBe(false);
    expect(canInvite(board({ members: 3, closed: true }))).toBe(false);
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
    mockRequest.mockResolvedValue({ ok: false, status: 409, json: async () => ({ error: 'FULL' }) });
    const err = await fillCell('b1', 0, {} as never).catch((e) => e);
    expect(err).toBeInstanceOf(DrawingError);
    expect(err.code).toBe('FULL');
    expect(errorText(err)).toBe('이미 10명이 다 찼어요');
    expect(errorText(new Error('x'))).toBe('잠시 뒤에 다시 시도해 주세요');
  });

  test('로그인하지 않았으면 서버를 부르지 않는다', async () => {
    mockToken.mockResolvedValue(null);
    await expect(createBoard('ROWS_4')).rejects.toMatchObject({ code: 'NO_LOGIN' });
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
    expect(DEFAULT_STAT).toEqual({ caption: '', routeScale: 0.8, showTime: true, showPace: false, routeStyle: 'plain' });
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

describe('새로 채우는 칸', () => {
  const filled = (...slots: number[]) => board({ cells: slots.map((slot) => ({ slot }) as never) });

  it('가장 위의 빈 칸에 들어간다', () => {
    expect(nextSlot(filled())).toBe(0);
    expect(nextSlot(filled(0, 1, 2))).toBe(3);
  });

  it('빈자리가 있으면 그 자리가 먼저다', () => {
    expect(nextSlot(filled(0, 2))).toBe(1);
  });
});

describe('보관함 카드와 전체 보기의 판', () => {
  const cell = (slot: number, over: Record<string, unknown> = {}) =>
    ({ slot, mine: false, hidden: false, name: `러너${slot}`, record: { points: [] }, ...over }) as never;
  const b = (id: string, over: Partial<BoardView> = {}) =>
    board({ id, filled: 0, members: 3, cells: [], closesAt: '2026-12-19T15:00:00Z', ...over });

  it('내 칸을 아직 안 올린 판이 먼저, 그다음 올린 판, 마감된 판은 맨 뒤이고 묶음 안에서는 마감이 가까운 순이다', () => {
    const todoLate = b('todo-late', { closesAt: '2026-12-19T15:00:00Z' });
    const todoSoon = b('todo-soon', { closesAt: '2026-12-17T15:00:00Z' });
    const doneSoon = b('done-soon', { closesAt: '2026-12-16T15:00:00Z', cells: [cell(0, { mine: true })], filled: 1 });
    const doneLate = b('done-late', { closesAt: '2026-12-18T15:00:00Z', cells: [cell(0, { mine: true })], filled: 1 });
    const closed = b('closed', { closed: true, closesAt: '2026-12-10T15:00:00Z' });
    expect(sortBoards([closed, doneLate, todoLate, doneSoon, todoSoon]).map((x) => x.id))
      .toEqual(['todo-soon', 'todo-late', 'done-soon', 'done-late', 'closed']);
  });

  it('원래 배열은 바꾸지 않는다', () => {
    const list = [b('a', { closed: true }), b('b')];
    sortBoards(list);
    expect(list.map((x) => x.id)).toEqual(['a', 'b']);
  });

  it('판의 이름은 먼저 올린 두 사람과 나머지 인원이다', () => {
    expect(boardTitle(b('x', { members: 4, cells: [cell(1), cell(0), cell(2)] }))).toBe('러너0, 러너1 외 2명');
    expect(boardTitle(b('x', { members: 2, cells: [cell(0), cell(1)] }))).toBe('러너0, 러너1');
    expect(boardTitle(b('x', { members: 1, cells: [cell(0)] }))).toBe('러너0');
    expect(boardTitle(b('x', { members: 3, cells: [] }))).toBe('새 함께 그리기 · 3명');
  });

  it('숨긴 칸의 이름은 판 이름에 쓰지 않는다', () => {
    expect(boardTitle(b('x', { members: 2, cells: [cell(0, { hidden: true, name: null }), cell(1)] }))).toBe('러너1 외 1명');
  });

  it('막대는 채운 칸에 내 칸 표시가 붙고 열려 있으면 끝에 빈 칸이 하나 붙는다', () => {
    expect(boardDots(b('x', { cells: [cell(0), cell(1, { mine: true })] }))).toEqual(['filled', 'mine', 'add']);
    expect(boardDots(b('x', { closed: true, cells: [cell(0)] }))).toEqual(['filled']);
    const ten = Array.from({ length: 10 }, (_, i) => cell(i));
    expect(boardDots(b('x', { cells: ten }))).toHaveLength(10);
  });

  it('상태 글은 칸 수와 내 칸 상태이고 마감이면 내 칸 상태가 없다', () => {
    expect(boardSummary(b('x', { filled: 3 }))).toEqual({ count: '3칸 채움', mine: 'todo' });
    expect(boardSummary(b('x', { filled: 2, cells: [cell(0, { mine: true })] }))).toEqual({ count: '2칸 채움', mine: 'done' });
    expect(boardSummary(b('x', { filled: 10, closed: true }))).toEqual({ count: '10칸 모두 채움', mine: null });
  });

  it('버튼은 내 칸을 안 올렸으면 채우기, 마감이거나 다 찼으면 이미지·영상 만들기이고 그 밖에는 없다', () => {
    expect(boardAction(b('x'))).toBe('fill');
    const mine = [cell(0, { mine: true })];
    expect(boardAction(b('x', { filled: 1, cells: mine }))).toBeNull();
    expect(boardAction(b('x', { filled: 2, closed: true, cells: mine }))).toBe('make');
    expect(boardAction(b('x', { filled: 1, closed: true, cells: mine }))).toBeNull();
    expect(boardAction(b('x', { filled: 10, cells: mine }))).toBe('make');
  });
});

describe('붙여 넣은 초대에서 판 찾기', () => {
  const id = '8b2ac57e-f764-497d-b432-6f1ff7bbb933';

  it('공유 글 전체, 링크, id만 있어도 찾는다', () => {
    expect(inviteIdFromText(`Runary 함께 그리기에 참여해 주세요\nfrontend://drawing/invite/${id}`)).toBe(id);
    expect(inviteIdFromText(`frontend://drawing/invite/${id}`)).toBe(id);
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

  it('inviteLink가 만든 링크에서 같은 id를 찾는다', () => {
    expect(inviteIdFromText(inviteLink(id))).toBe(id);
  });
});
