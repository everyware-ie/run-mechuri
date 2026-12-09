import { getSavedToken, request } from '@/lib/account';

// FRD: docs/specs/frd/group-drawing.md
// 규칙은 서버가 판단하고, 이 파일은 서버 호출과 화면이 쓰는 순수 계산(주, 칸 위치, 보일 부분, 경로 줄이기)만 둔다.

// 2×2는 2026-12 회의에서 뺐다. 배치가 다시 늘 때를 위해 서버 필드는 남기고 값은 하나다
export type Layout = 'ROWS_4';
export const LAYOUTS: { id: Layout; name: string; hint: string }[] = [
  { id: 'ROWS_4', name: '세로 4행', hint: '가로 띠 네 개' },
];
export const layoutName = (layout: Layout) => LAYOUTS.find((l) => l.id === layout)?.name ?? '';

export const CELLS = 4;
export const MAX_NAME = 10;
export const DEFAULT_BACKGROUNDS = [1, 2, 3, 4, 5, 6].map((n) => `default-${n}`);
export const PHOTO_BACKGROUND = 'photo';

/** FRD §5 칸에 보이는 것. 이름과 거리는 항상, 한 줄 글은 쓰면, 시간과 페이스는 켜면 보인다. */
export const MAX_CAPTION = 20;
export const ROUTE_SCALE_MIN = 0.5;
export const ROUTE_SCALE_MAX = 1;
export type StatOptions = { caption: string; routeScale: number; showTime: boolean; showPace: boolean };
export const DEFAULT_STAT: StatOptions = { caption: '', routeScale: 0.8, showTime: true, showPace: false };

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
};
export type BoardView = {
  id: string;
  layout: Layout;
  weekStart: string;
  closesAt: string;
  closed: boolean;
  filled: number;
  locked: boolean;
  cells: CellView[];
};
export type Preview = {
  inviter: string;
  layout: Layout;
  weekStart: string;
  closesAt: string;
  closed: boolean;
  filled: number;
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
  LOCKED: '4칸이 다 차서 기록을 바꿀 수 없어요',
  FULL: '이미 4칸이 다 찼어요',
  SLOT_TAKEN: '방금 다른 사람이 이 칸을 채웠어요',
  ALREADY_HAS_CELL: '이 판에는 이미 내 칸이 있어요',
  OUT_OF_WEEK: '이번 주에 뛴 기록만 올릴 수 있어요',
  INVALID_NAME: '이름은 1~10자로 적어 주세요',
  INVALID_CAPTION: `한 줄 글은 ${MAX_CAPTION}자까지 적을 수 있어요`,
  INVALID_ROUTE_SCALE: '경로 크기를 다시 골라 주세요',
  NOT_MEMBER: '참여한 판이 아니에요',
  NO_BOARD: '찾을 수 없는 판이에요',
};
export const errorText = (e: unknown) =>
  (e instanceof DrawingError && ERROR_TEXT[e.code]) || '잠시 뒤에 다시 시도해 주세요';

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await getSavedToken();
  if (!token) throw new DrawingError('NO_LOGIN', 401);
  const res = await request(path, { ...init, token });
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

/** FRD §4 아래 버튼: 다 차면 영상 만들기, 아니면 초대 링크 보내기. 마감된 판은 채워진 칸이 있으면 영상 만들기. */
export function primaryAction(board: BoardView): 'invite' | 'video' | 'none' {
  if (board.locked) return 'video';
  if (board.closed) return board.filled > 0 ? 'video' : 'none';
  return 'invite';
}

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

/** 9:16 틀 안의 네 칸 위치(위에서 아래로). 칸 사이는 DIVIDER만큼 비운다(FRD §9). */
export function cellRects(_layout: Layout, frame: { width: number; height: number } = FRAME, gap = DIVIDER): Rect[] {
  const cols = 1;
  const rows = 4;
  const w = (frame.width - gap * (cols - 1)) / cols;
  const h = (frame.height - gap * (rows - 1)) / rows;
  const rects: Rect[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) rects.push({ x: c * (w + gap), y: r * (h + gap), width: w, height: h });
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

/** 초대 링크. 스킴은 앱 설정(app.json scheme)을 따른다. 앱 미설치자 처리는 팀 확정 전이다(FRD §3). */
export const inviteLink = (id: string) => `frontend://drawing/invite/${id}`;

/** 경로를 칸 안에 맞춰 SVG path 문자열로 만든다. 비율은 유지하고 가운데에 둔다. */
export function routePath(points: DrawingPoint[], width: number, height: number, pad = 0.12): string {
  if (points.length < 2 || width <= 0 || height <= 0) return '';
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
  return points
    .map((p, i) => {
      const x = offX + (p.longitude - minLon) * kx * s;
      const y = offY + (maxLat - p.latitude) * s;
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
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
