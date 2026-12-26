import { getSavedToken, request } from '@/lib/account';

// FRD: docs/specs/frd/group-drawing.md
// 규칙은 서버가 판단하고, 이 파일은 서버 호출과 화면이 쓰는 순수 계산(주, 칸 위치, 보일 부분, 경로 줄이기)만 둔다.

// 2×2는 2026-12 회의에서 뺐다. 배치가 다시 늘 때를 위해 서버 필드는 남기고 값은 하나다
export type Layout = 'ROWS_4';

// 2026-12-14 결정: 한 판은 2명부터 10명까지. 칸은 참여한 사람만큼 늘어난다
export const MIN_CELLS = 2;
export const MAX_CELLS = 10;
export const MAX_NAME = 10;
export const DEFAULT_BACKGROUNDS = [1, 2, 3, 4, 5, 6].map((n) => `default-${n}`);
export const PHOTO_BACKGROUND = 'photo';

/** FRD §5 칸에 보이는 것. 이름과 거리는 항상, 한 줄 글은 쓰면, 시간과 페이스는 켜면 보인다. */
export const MAX_CAPTION = 20;
export const ROUTE_SCALE_MIN = 0.5;
export const ROUTE_SCALE_MAX = 1;
/** 경로 선 스타일(FRD §5). 서버가 받는 값이다. */
export type RouteStyle = 'plain' | 'neon' | 'dash';
export const ROUTE_STYLES: { id: RouteStyle; label: string }[] = [
  { id: 'plain', label: '기본' }, { id: 'neon', label: '네온' }, { id: 'dash', label: '점선' },
];
/** 옛 칸이나 모르는 값은 기본으로 본다. */
export const routeStyleOf = (value: string | null | undefined): RouteStyle =>
  ROUTE_STYLES.find((s) => s.id === value)?.id ?? 'plain';
export type StatOptions = { caption: string; routeScale: number; showTime: boolean; showPace: boolean; routeStyle: RouteStyle };
export const DEFAULT_STAT: StatOptions = { caption: '', routeScale: 0.8, showTime: true, showPace: false, routeStyle: 'plain' };

export type DrawingPoint = { latitude: number; longitude: number };
export type CellRecord = { startedAt: number; durationSeconds: number; distanceMeters: number; points: DrawingPoint[] };
export type CellView = {
  slot: number;
  mine: boolean;
  hidden: boolean;
  name: string | null;
  background: string | null;
  cropX: number | null;
  cropY: number | null;
  photoUrl: string | null;
  record: CellRecord | null;
  caption: string | null;
  routeScale: number | null;
  showTime: boolean | null;
  showPace: boolean | null;
  routeStyle: string | null;
};
export type BoardView = {
  id: string;
  layout: Layout;
  weekStart: string;
  closesAt: string;
  closed: boolean;
  filled: number;
  /** 참여한 사람 수 */
  members: number;
  /** 보이는 칸 수. 참여한 사람 수만큼이고 2~10칸이다 */
  slots: number;
  cells: CellView[];
};
export type Preview = {
  inviter: string;
  layout: Layout;
  weekStart: string;
  closesAt: string;
  closed: boolean;
  filled: number;
  members: number;
  full: boolean;
  member: boolean;
};
export type CellRequest = Partial<Omit<StatOptions, 'caption'>> & {
  caption?: string;
  name: string;
  background: string;
  cropX?: number;
  cropY?: number;
  record: CellRecord;
};
export type ReportReason = 'INAPPROPRIATE' | 'HARASSMENT' | 'PRIVACY' | 'OTHER';
export const REPORT_REASONS: { id: ReportReason; label: string }[] = [
  { id: 'INAPPROPRIATE', label: '부적절한 사진이나 이름' },
  { id: 'HARASSMENT', label: '괴롭힘이나 혐오' },
  { id: 'PRIVACY', label: '개인 정보가 보여요' },
  { id: 'OTHER', label: '그 밖의 이유' },
];

/** 서버가 {"error": 코드}로 돌려 준 실패. 화면은 코드로 문구를 고른다. */
export class DrawingError extends Error {
  constructor(readonly code: string, readonly status: number) {
    super(code);
  }
}

const ERROR_TEXT: Record<string, string> = {
  CLOSED: '마감돼서 더 올릴 수 없어요',
  FULL: '이미 10명이 다 찼어요',
  SLOT_TAKEN: '다른 사람과 동시에 올렸어요. 다시 올려 주세요',
  ALREADY_HAS_CELL: '이 함께 그리기에는 이미 내 칸이 있어요',
  OUT_OF_WEEK: '이번 주에 뛴 기록만 올릴 수 있어요',
  INVALID_NAME: '이름은 1~10자로 적어 주세요',
  INVALID_CAPTION: `한 줄 글은 ${MAX_CAPTION}자까지 적을 수 있어요`,
  INVALID_ROUTE_SCALE: '경로 크기를 다시 골라 주세요',
  NOT_MEMBER: '참여한 함께 그리기가 아니에요',
  NO_BOARD: '찾을 수 없는 함께 그리기예요',
  TIMEOUT: '서버 응답이 늦어요. 잠시 뒤에 다시 시도해 주세요',
};
export const errorText = (e: unknown) =>
  (e instanceof DrawingError && ERROR_TEXT[e.code]) || '잠시 뒤에 다시 시도해 주세요';

/**
 * 요청을 포기하는 시간. 운영 서버가 쉬다가 깨어나는 데 최대 37초가 걸려서(2026-12-16 측정) 그보다 길게 둔다.
 * 짧게 잡으면 서버가 거의 다 깨어났을 때 끊고 다시 처음부터 기다리게 된다.
 */
export const REQUEST_TIMEOUT_MS = 45_000;
/** 이보다 오래 걸리면 화면에 기다리는 이유를 알린다(FRD §1). */
export const SLOW_AFTER_MS = 3_000;

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await getSavedToken();
  if (!token) throw new DrawingError('NO_LOGIN', 401);
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), REQUEST_TIMEOUT_MS);
  let res: Response;
  try {
    res = await request(path, { ...init, token, signal: abort.signal });
  } catch (e) {
    if (abort.signal.aborted) throw new DrawingError('TIMEOUT', 0);
    throw e;
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new DrawingError((body as { error?: string }).error ?? 'UNKNOWN', res.status);
  return body as T;
}

const json = (v: unknown) => JSON.stringify(v);

export const createBoard = (layout: Layout) => call<BoardView>('/boards', { method: 'POST', body: json({ layout }) });
export const currentBoards = () => call<BoardView[]>('/boards/current');
export const getBoard = (id: string) => call<BoardView>(`/boards/${id}`);
export const getPreview = (id: string) => call<Preview>(`/boards/${id}/preview`);
export const joinBoard = (id: string) => call<void>(`/boards/${id}/join`, { method: 'POST' });
export const fillCell = (id: string, slot: number, body: CellRequest) =>
  call<BoardView>(`/boards/${id}/cells/${slot}`, { method: 'PUT', body: json(body) });
export const removeCell = (id: string, slot: number) => call<void>(`/boards/${id}/cells/${slot}`, { method: 'DELETE' });
export const reportCell = (id: string, slot: number, reason: ReportReason) =>
  call<void>(`/boards/${id}/cells/${slot}/report`, { method: 'POST', body: json({ reason }) });
export const hideCell = (id: string, slot: number) => call<void>(`/boards/${id}/cells/${slot}/hide`, { method: 'POST' });

/** 사진을 올린다. 파일은 앱 캐시의 file:// 경로다. */
export async function uploadCellPhoto(id: string, slot: number, fileUri: string): Promise<void> {
  const token = await getSavedToken();
  if (!token) throw new DrawingError('NO_LOGIN', 401);
  const blob = await (await fetch(fileUri)).blob();
  const res = await request(`/boards/${id}/cells/${slot}/photo`, {
    method: 'PUT',
    token,
    body: blob,
    headers: { 'Content-Type': 'image/jpeg' },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new DrawingError((body as { error?: string }).error ?? 'UNKNOWN', res.status);
  }
}

/** 내 칸이 이 판에 있으면 그 칸. 없으면 null. */
export const myCell = (board: BoardView) => board.cells.find((c) => c.mine) ?? null;

/** FRD §4 이미지는 2칸 이상 채워졌을 때 만들 수 있다. 마감 전에는 칸이 바뀔 수 있어 다시 만들면 된다. */
export const canShare = (board: BoardView) => board.filled >= MIN_CELLS;

/** FRD §4 초대 링크는 마감 전이고 10명이 안 찼을 때만 보낸다. */
/** 새로 채울 칸 번호(채운 칸 바로 아래). 서버가 올린 순서대로 배정하므로 보내는 번호는 참고용이다(FRD §5). */
export const nextSlot = (board: BoardView) => {
  const used = new Set(board.cells.map((c) => c.slot));
  let slot = 0;
  while (used.has(slot)) slot++;
  return slot;
};

export const canInvite = (board: BoardView) => !board.closed && board.members < MAX_CELLS;

/** 마감까지 남은 시간 문구. */
export function remainingText(closesAt: string, now = Date.now()): string {
  const ms = new Date(closesAt).getTime() - now;
  if (ms <= 0) return '마감';
  const hours = Math.floor(ms / 3_600_000);
  if (hours >= 24) return `${Math.floor(hours / 24)}일 ${hours % 24}시간 남음`;
  if (hours >= 1) return `${hours}시간 남음`;
  return `${Math.max(1, Math.floor(ms / 60_000))}분 남음`;
}

/** FRD §5 이번 주(일~토)에 시작한 기록만 올린다. 기기의 시간대 기준이다. */
export function weekStartOf(now: Date): Date {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  d.setDate(d.getDate() - d.getDay());
  return d;
}
export function isThisWeek(startedAtIso: string, now = new Date()): boolean {
  const t = new Date(startedAtIso).getTime();
  if (Number.isNaN(t)) return false;
  const from = weekStartOf(now);
  const to = new Date(from);
  to.setDate(to.getDate() + 7);
  return t >= from.getTime() && t < to.getTime();
}

export type Rect = { x: number; y: number; width: number; height: number };
export const FRAME = { width: 1080, height: 1920 } as const;
export const DIVIDER = 6;

/** 칸 수에 따른 열 수. 5칸까지는 한 줄, 6칸부터는 두 줄로 칸이 너무 얇아지지 않게 한다(2026-12-14 결정). */
export const columnsFor = (count: number) => (count <= 5 ? 1 : 2);

/** 한 줄 칸의 비율은 9:4(가로 ÷ 세로 = 2.25)다. 기존 디자인의 칸이다. */
export const ROW_ASPECT = 9 / 4;

/** 앱 화면의 칸. 칸 수와 상관없이 항상 한 줄 9:4이고 틀 폭(1080)에 맞춘 값이다(FRD §4). */
export const CARD_RECT: Rect = { x: 0, y: 0, width: FRAME.width, height: FRAME.width / ROW_ASPECT };

/** 앱 화면(판 화면)의 칸 위치. 항상 세로 한 줄로 쌓고 화면은 스크롤한다. */
export function cardRects(count: number, gap = DIVIDER): Rect[] {
  const n = Math.min(MAX_CELLS, Math.max(1, Math.floor(count)));
  return Array.from({ length: n }, (_, i) => ({ ...CARD_RECT, y: i * (CARD_RECT.height + gap) }));
}

/**
 * 이미지와 영상의 9:16 틀 안의 칸 위치(위에서 아래로, 두 줄이면 왼쪽부터). 칸 사이는 gap만큼 비운다(FRD §9).
 * 5칸까지는 한 줄 9:4이고 틀을 넘으면 높이를 줄인다. 6칸부터는 두 줄이고 5행이 틀에 꽉 차는 크기(1.42:1) 하나로 둔다.
 * 칸이 적어도 가운데로 모으지 않고 위에서부터 채운다(2026-12-14 결정).
 */
export function cellRects(count: number, frame: { width: number; height: number } = FRAME, gap = DIVIDER): Rect[] {
  const n = Math.min(MAX_CELLS, Math.max(1, Math.floor(count)));
  const cols = columnsFor(n);
  const rows = Math.ceil(n / cols);
  const w = (frame.width - gap * (cols - 1)) / cols;
  const maxRows = MAX_CELLS / 2;
  const h = cols === 1
    ? Math.min(w / ROW_ASPECT, (frame.height - gap * (rows - 1)) / rows)
    : (frame.height - gap * (maxRows - 1)) / maxRows;
  const rects: Rect[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (rects.length < n) rects.push({ x: c * (w + gap), y: r * (h + gap), width: w, height: h });
    }
  }
  return rects;
}

/**
 * FRD §6 칸에 보일 사진의 부분(원본 사진 픽셀).
 * 사진은 9:16 틀을 덮도록 맞춘 뒤, 칸 크기만큼의 창을 중심점에 대고 사진 밖으로 나가지 않게 멈춘다.
 * 중심은 사진 기준 0~1 비율 한 점이라 배치가 달라도 같은 선택을 쓴다.
 */
export function visibleRegion(photo: { width: number; height: number }, cell: Rect, cropX: number, cropY: number,
                              frame: { width: number; height: number } = FRAME): Rect {
  const scale = Math.max(frame.width / photo.width, frame.height / photo.height);
  const w = Math.min(photo.width, cell.width / scale);
  const h = Math.min(photo.height, cell.height / scale);
  const x = Math.max(0, Math.min(photo.width - w, cropX * photo.width - w / 2));
  const y = Math.max(0, Math.min(photo.height - h, cropY * photo.height - h / 2));
  return { x, y, width: w, height: h };
}

/** 서버로 올리는 경로 크기를 줄인다. 처음과 끝은 남기고 일정 간격으로 고른다. */
export function thinPoints<T>(points: T[], max = 400): T[] {
  if (points.length <= max) return points;
  const out: T[] = [];
  const step = (points.length - 1) / (max - 1);
  for (let i = 0; i < max; i++) out.push(points[Math.round(i * step)]);
  return out;
}

export function formatCellStats(distanceMeters: number, durationSeconds: number): { distance: string; time: string } {
  const km = (distanceMeters / 1000).toFixed(2);
  const total = Math.round(durationSeconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return { distance: `${km}km`, time: h > 0 ? `${h}:${mm}:${ss}` : `${m}:${ss}` };
}

/** 평균 페이스(초/km). 거리나 시간이 없으면 null. */
export function paceSecPerKm(distanceMeters: number, durationSeconds: number): number | null {
  if (!(distanceMeters > 0) || !(durationSeconds > 0)) return null;
  return durationSeconds / (distanceMeters / 1000);
}

/** 칸에 쓰는 글자들. 이름과 거리는 항상 있고, 시간과 페이스는 켰을 때만 있다(FRD §5). 한 줄 글은 따로 다룬다. */
export function statTexts(record: CellRecord, name: string, opts: Pick<StatOptions, 'showTime' | 'showPace'>) {
  const { distance, time } = formatCellStats(record.distanceMeters, record.durationSeconds);
  const pace = paceSecPerKm(record.distanceMeters, record.durationSeconds);
  const paceText = pace === null ? '-' : `${Math.floor(Math.round(pace) / 60)}'${String(Math.round(pace) % 60).padStart(2, '0')}"`;
  return { name, distance, time: opts.showTime ? time : null, pace: opts.showPace ? paceText : null };
}

const BOARD_ID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
/**
 * 붙여 넣은 글에서 판 id를 찾는다. 공유 글 전체, 링크(`.../drawing/invite/<id>`), id만 있는 경우 모두 된다.
 * 메신저가 앱 전용 주소를 눌러지는 링크로 바꿔 주지 않아도 복사한 글로 참여할 수 있게 한다(FRD §3).
 */
export function inviteIdFromText(text: string): string | null {
  const found = text.match(BOARD_ID);
  return found ? found[0].toLowerCase() : null;
}

/** 초대 링크. 스킴은 앱 설정(app.json scheme)을 따른다. 앱 미설치자 처리는 팀 확정 전이다(FRD §3). */
export const inviteLink = (id: string) => `frontend://drawing/invite/${id}`;

/** 경로를 칸 안에 맞춰 놓은 좌표들. 비율은 유지하고 가운데에 둔다. 영상 합성도 이 좌표를 그대로 쓴다. */
export function routePoints(points: DrawingPoint[], width: number, height: number, pad = 0.12): { x: number; y: number }[] {
  if (points.length < 2 || width <= 0 || height <= 0) return [];
  const lats = points.map((p) => p.latitude);
  const lons = points.map((p) => p.longitude);
  const minLat = Math.min(...lats), maxLat = Math.max(...lats);
  const minLon = Math.min(...lons), maxLon = Math.max(...lons);
  // 위도 1도와 경도 1도의 길이가 다르다. 경도는 위도의 cos만큼 좁다
  const kx = Math.cos(((minLat + maxLat) / 2) * Math.PI / 180);
  const spanX = Math.max((maxLon - minLon) * kx, 1e-9);
  const spanY = Math.max(maxLat - minLat, 1e-9);
  const boxW = width * (1 - pad * 2), boxH = height * (1 - pad * 2);
  const s = Math.min(boxW / spanX, boxH / spanY);
  const offX = (width - spanX * s) / 2, offY = (height - spanY * s) / 2;
  return points.map((p) => ({ x: offX + (p.longitude - minLon) * kx * s, y: offY + (maxLat - p.latitude) * s }));
}

/** 경로를 칸 안에 맞춰 SVG path 문자열로 만든다. */
export function routePath(points: DrawingPoint[], width: number, height: number, pad = 0.12): string {
  return routePoints(points, width, height, pad)
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
}

/** 기본 배경 ID(default-1~6)를 앱의 기본 이미지로 바꾼다. */
export const defaultBackgroundIndex = (background: string | null) => {
  const n = Number(background?.replace('default-', ''));
  return Number.isInteger(n) && n >= 1 && n <= 6 ? n - 1 : -1;
};

/** 경로 SVG path의 처음과 끝 점. 시작 점과 도착 깃발을 놓는 데 쓴다. */
export function pathEnds(path: string): { start: { x: number; y: number }; end: { x: number; y: number } } | null {
  const nums = path.match(/-?\d+(?:\.\d+)?/g);
  if (!nums || nums.length < 4) return null;
  const n = nums.map(Number);
  return { start: { x: n[0], y: n[1] }, end: { x: n[n.length - 2], y: n[n.length - 1] } };
}

/** 경로 크기를 허용 범위 안으로 맞춘다. */
export const clampRouteScale = (v: number) => Math.min(ROUTE_SCALE_MAX, Math.max(ROUTE_SCALE_MIN, v));

/** 기록의 좌표에서 위도와 경도만 남긴다. */
export const drawingPointsOf = (coordinates: { latitude: number; longitude: number }[]): DrawingPoint[] =>
  coordinates.map((c) => ({ latitude: c.latitude, longitude: c.longitude }));

/** 영상에서 경로가 그려지는 방식. 동시에: 모든 칸이 같은 시간에, 차례로: 한 칸씩 이어서(FRD §9). */
export type ClipMode = 'together' | 'sequence';
/** 영상 길이. 그리는 9초 뒤 완성된 장면을 3초 보여 준다(기존 영상과 같은 12초). */
export const CLIP_DRAW_SECONDS = 9;
export const CLIP_HOLD_SECONDS = 3;

/**
 * 영상의 칸 하나가 지금까지 그려진 비율(0~1). t는 그리는 구간 안의 진행(0~1).
 * 차례로일 때 앞 칸이 끝나야 다음 칸이 시작한다. 네이티브(BoardClip.swift)가 같은 식을 쓴다.
 */
export function cellProgress(mode: ClipMode, index: number, count: number, t: number): number {
  const clamped = Math.min(1, Math.max(0, t));
  if (mode === 'together' || count <= 1) return clamped;
  return Math.min(1, Math.max(0, clamped * count - index));
}

// FRD §1 진입: 보관함 카드와 전체 보기가 판을 보이는 방법

/**
 * 판을 보이는 순서. 내 칸을 아직 안 올린 열린 판이 먼저(지금 할 일), 그다음 내 칸을 올린 열린 판,
 * 마감된 판은 맨 뒤다. 같은 묶음 안에서는 마감이 가까운 순이다.
 */
export function sortBoards(boards: BoardView[]): BoardView[] {
  const rank = (b: BoardView) => (b.closed ? 2 : myCell(b) ? 1 : 0);
  return [...boards].sort((a, b) => rank(a) - rank(b) || new Date(a.closesAt).getTime() - new Date(b.closesAt).getTime());
}

/** 판의 이름: 먼저 올린 두 사람과 나머지 인원(`서연, 민준 외 2명`). 아무도 안 올렸으면 인원만 보인다. */
export function boardTitle(board: BoardView): string {
  const names = board.cells
    .filter((c) => !c.hidden && !!c.name)
    .sort((a, b) => a.slot - b.slot)
    .slice(0, 2)
    .map((c) => c.name as string);
  if (names.length === 0) return `새 함께 그리기 · ${board.members}명`;
  const rest = Math.max(0, board.members - names.length);
  return rest > 0 ? `${names.join(', ')} 외 ${rest}명` : names.join(', ');
}

/** 채운 칸을 막대로 보이는 점들. 내 칸은 따로 칠하고, 열려 있으면 새로 채울 빈 칸이 끝에 붙는다. */
export type BoardDot = 'filled' | 'mine' | 'add';
export function boardDots(board: BoardView): BoardDot[] {
  const dots: BoardDot[] = [...board.cells].sort((a, b) => a.slot - b.slot).map((c) => (c.mine ? 'mine' : 'filled'));
  if (!board.closed && board.cells.length < MAX_CELLS) dots.push('add');
  return dots;
}

/** 행의 상태 글: `3칸 채움`과 내 칸 상태. 마감이거나 10칸이 다 차면 내 칸 상태는 보이지 않는다. */
export function boardSummary(board: BoardView): { count: string; mine: 'todo' | 'done' | null } {
  const count = board.filled >= MAX_CELLS ? `${MAX_CELLS}칸 모두 채움` : `${board.filled}칸 채움`;
  if (board.closed) return { count, mine: null };
  return { count, mine: myCell(board) ? 'done' : 'todo' };
}

/**
 * 행에 붙는 버튼. 내 칸을 아직 안 올린 열린 판은 `내 칸 채우기`, 마감됐거나 다 찬 판은
 * 결과물을 만들 수 있을 때 `이미지·영상 만들기`다. 그 밖에는 버튼이 없다.
 */
export function boardAction(board: BoardView): 'fill' | 'make' | null {
  if (!board.closed && !myCell(board)) return 'fill';
  if ((board.closed || board.filled >= MAX_CELLS) && canShare(board)) return 'make';
  return null;
}
