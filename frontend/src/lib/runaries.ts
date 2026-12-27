import type { SavedResult } from '@/lib/results-store';

// FRD: docs/specs/frd/group-drawing.md §1 진입, §2 만들기, §14 화면 문구
// 기간, 이름, 상태 글, 보관함 목록의 순서처럼 화면과 서버에 기대지 않는 계산만 둔다.
// 날짜는 모두 'YYYY-MM-DD' 글자이고 한국 날짜다. 기기 시간대가 달라도 서버와 같은 날을 가리킨다.

export type Period = { startDate: string; endDate: string };
export type Thumb = {
  slot: number;
  background: string;
  cropX: number | null;
  cropY: number | null;
  photoUrl: string | null;
  routeStyle: string | null;
  points: { latitude: number; longitude: number }[];
};
/** 보관함 목록의 하나. 경로는 작은 그림에 쓸 만큼만 들어 있다. */
export type BoardSummary = Period & {
  id: string;
  name: string | null;
  closesAt: string;
  closed: boolean;
  filled: number;
  members: number;
  mine: boolean;
  /** 내 러닝이 받은 응원 가운데 아직 안 본 것 */
  newCheers?: number;
  thumbs: Thumb[];
};

export const MAX_BOARD_NAME = 20;
export const INTRO = '친구들과 뛴 길을 한 장에 모으는 러닝 다이어리';
const DAY = 86_400_000;
const WEEKDAYS = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'];

const ms = (day: string) => Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)));
const dayOf = (time: number) => new Date(time).toISOString().slice(0, 10);

export const koreaToday = (now = Date.now()) => dayOf(now + 9 * 3_600_000);
export const addDays = (day: string, n: number) => dayOf(ms(day) + n * DAY);
export const daysBetween = (from: string, to: string) => Math.round((ms(to) - ms(from)) / DAY);
export const weekdayOf = (day: string) => new Date(ms(day)).getUTCDay();

export function thisWeek(today: string): Period {
  const startDate = addDays(today, -weekdayOf(today));
  return { startDate, endDate: addDays(startDate, 6) };
}
export function thisMonth(today: string): Period {
  const [y, m] = [Number(today.slice(0, 4)), Number(today.slice(5, 7))];
  return { startDate: dayOf(Date.UTC(y, m - 1, 1)), endDate: dayOf(Date.UTC(y, m, 0)) };
}
const same = (a: Period, b: Period) => a.startDate === b.startDate && a.endDate === b.endDate;
/** 고른 날짜가 이번 주나 이번 달과 같으면 그 버튼이 선택된다. */
export const quickOf = (p: Period, today: string): 'week' | 'month' | null =>
  same(p, thisWeek(today)) ? 'week' : same(p, thisMonth(today)) ? 'month' : null;

/** 시작하는 날은 제한이 없다. 끝나는 날보다 뒤로 고르면 끝나는 날이 7일째로 바뀐다. */
export const withStart = (p: Period, startDate: string): Period =>
  ({ startDate, endDate: startDate > p.endDate ? addDays(startDate, 6) : p.endDate });
/** 끝나는 날은 오늘과 시작하는 날 가운데 늦은 날부터 고를 수 있다. */
export const earliestEnd = (p: Period, today: string) => (p.startDate > today ? p.startDate : today);

/** 창을 열어 둔 채 날이 바뀌었을 때의 기간. 이번 주와 이번 달은 새 주와 달이 되고, 직접 고른 날은 이미 지난 끝나는 날만 바뀐다. */
export function periodOn(p: Period, was: string, today: string): Period {
  const quick = quickOf(p, was);
  if (quick) return quick === 'week' ? thisWeek(today) : thisMonth(today);
  return p.endDate < today ? { ...p, endDate: earliestEnd(p, today) } : p;
}

export const dayText = (day: string) => `${Number(day.slice(5, 7))}월 ${Number(day.slice(8, 10))}일`;
export const monthText = (month: string) => `${Number(month.slice(0, 4))}년 ${Number(month.slice(5, 7))}월`;
/** `12월 20일 ~ 26일`, 달이 바뀌면 `12월 29일 ~ 1월 4일`, 하루면 `12월 20일`. */
export function periodText({ startDate, endDate }: Period): string {
  if (startDate === endDate) return dayText(startDate);
  const sameMonth = startDate.slice(0, 7) === endDate.slice(0, 7);
  return `${dayText(startDate)} ~ ${sameMonth ? `${Number(endDate.slice(8, 10))}일` : dayText(endDate)}`;
}

/** 이름을 정하지 않았을 때의 이름. 이번 주가 끝나면 날짜로 바뀐다. */
export function defaultName(p: Period, today: string): string {
  if (same(p, thisWeek(today))) return '이번 주 러너리즈';
  if (same(p, thisMonth(p.startDate))) return `${Number(p.startDate.slice(5, 7))}월 러너리즈`;
  return `${periodText(p)} 러너리즈`;
}
export const boardName = (b: Period & { name: string | null }, today: string) => b.name ?? defaultName(b, today);

/** 이름 옆에 붙이는 기간. 이름이 이미 그 기간이면 두 번 쓰지 않는다. */
export function periodBeside(b: Period & { name: string | null }, today: string): string {
  const period = periodText(b);
  return boardName(b, today).startsWith(period) ? '' : ` · ${period}`;
}

export const notStarted = (p: Period, today: string) => p.startDate > today;
export const isOver = (p: Period, today: string) => p.endDate < today;

/** 끝나는 때: 오늘이면 `오늘 밤 12시까지`, 6일 안이면 요일, 더 남았으면 날짜로 쓴다. */
export function untilText(endDate: string, today: string): string {
  const left = daysBetween(today, endDate);
  if (left <= 0) return '오늘 밤 12시까지';
  return `${left <= 6 ? WEEKDAYS[weekdayOf(endDate)] : dayText(endDate)} 밤 12시까지`;
}
/** 올릴 러닝의 날짜: `오늘`, `어제`, 6일 안이면 `일요일`, 그 전은 `12월 3일`. 기간과 같이 한국 날짜로 센다. */
export function agoText(iso: string, today: string): string {
  const day = koreaToday(Date.parse(iso));
  const ago = daysBetween(day, today);
  if (ago <= 1) return ago === 1 ? '어제' : '오늘';
  return ago <= 6 ? WEEKDAYS[weekdayOf(day)] : dayText(day);
}
/** 남은 시간: `5일 남음`, 끝나는 날은 `오늘 밤 12시까지`. */
export const leftText = (endDate: string, today: string) => {
  const left = daysBetween(today, endDate);
  return left <= 0 ? '오늘 밤 12시까지' : `${left}일 남음`;
};

/** 모인 화면의 상태 줄(FRD §4, §14). */
export function boardStatus(b: Period & { closed: boolean; filled: number; members: number }, today: string): string {
  if (notStarted(b, today)) return `${b.members}명 함께 · ${dayText(b.startDate)} 시작`;
  if (b.closed) return b.filled > 0 ? `${b.filled}명 올림` : '올린 러닝 없음';
  const status = b.filled === 0 ? '첫 러닝 기다리는 중' : b.members < 2 ? '친구 기다리는 중'
    : b.filled >= b.members ? `${b.filled}명 모두 올림` : `${b.members}명 중 ${b.filled}명 올림`;
  return `${status} · ${leftText(b.endDate, today)}`;
}

// FRD §4 친구의 빈 자리
const WAITING_TEXT = ['운동화 끈 묶는 중', '양말 짝 찾는 중', '플레이리스트만 고르는 중', '꿈에서 달리는 중', '날씨 탓하는 중', '내일로 미루는 중'];
const MISSED_TEXT = ['이번엔 쉬어 감', '이번엔 응원 담당', '다음을 위해 충전 중'];
/** 글을 숫자로 바꾼다(FNV-1a). 어느 폰에서나 같다. */
const hash = (text: string) => [...text].reduce((h, c) => Math.imul(h ^ (c.codePointAt(0) ?? 0), 0x01000193) >>> 0, 0x811c9dc5);
/** 아직 안 올린 사람의 문구. 서버가 정하지 않아도 같은 날에는 모두에게 같고, 날이 바뀌면 바뀐다. 끝난 뒤에는 그대로다. */
export function seatText(boardId: string, key: string, today: string, closed: boolean): string {
  // key는 들어온 순서대로 커지는 번호라, 나란히 기다리는 사람끼리 문구가 덜 겹친다
  const seed = hash(boardId) + (/^\d{1,15}$/.test(key) ? Number(key) : hash(key));
  return closed ? MISSED_TEXT[seed % MISSED_TEXT.length] : WAITING_TEXT[(seed + ms(today) / DAY) % WAITING_TEXT.length];
}

/** 화면에 한 번이라도 들어온 자리의 수. 위에서부터 세고, 3분의 1쯤 보이면 들어온 것으로 본다. reach는 목록 위에서 화면 아래 끝까지의 길이다. */
export function revealed(heights: number[], gap: number, reach: number): number {
  let top = 0;
  for (let i = 0; i < heights.length; i++) {
    if (reach < top + heights[i] * 0.35) return i;
    top += heights[i] + gap;
  }
  return heights.length;
}

/** 이름 셋까지. 더 있으면 `민준, 하늘, 유진 외 4명`. */
export const nameList = (names: string[]) => (names.length <= 3 ? names.join(', ') : `${names.slice(0, 3).join(', ')} 외 ${names.length - 3}명`);

/** 카드의 상태 글. 여러 개를 낮은 줄로 보일 때(short)는 내 차례와 기다리는 말을 뺀다. */
export function statusText(b: Pick<BoardSummary, 'filled' | 'members' | 'mine'>, short = false): string {
  if (b.filled === 0) return '첫 러닝 기다리는 중';
  if (b.filled >= 2 && b.filled >= b.members) return `${b.filled}명 모두 올림`;
  if (!b.mine) return `${b.filled}명 올림${short ? '' : ' · 내 차례'}`;
  if (b.filled === 1) return `내 러닝 올림${short ? '' : ' · 친구 기다리는 중'}`;
  return `나 포함 ${b.filled}명 올림`;
}
/** 상태 글과 남은 시간. 아직 시작 전이면 사람 수와 시작하는 날을 쓴다. */
export const cardText = (b: BoardSummary, today: string, short = false) => (notStarted(b, today)
  ? `${b.members}명 함께 · ${dayText(b.startDate)} 시작`
  : `${statusText(b, short)} · ${leftText(b.endDate, today)}`);
export const isMyTurn = (b: BoardSummary, today: string) => !b.mine && !notStarted(b, today) && !isOver(b, today);

/** 끝나는 날이 가까운 것이 위다. 같으면 받은 순서(늦게 만든 것이 위)를 지킨다. */
export const sortOngoing = (boards: BoardSummary[]) =>
  [...boards].sort((a, b) => (a.endDate < b.endDate ? -1 : a.endDate > b.endDate ? 1 : 0));

/**
 * 기기에 있던 목록을 오늘 날짜로 다시 나눈다. 어제 끝난 것은 진행 중에서 내려온다.
 * 아무도 안 올린 채 끝난 것은 목록에 보이지 않는다.
 */
export function splitByToday(ongoing: BoardSummary[], ended: BoardSummary[], today: string) {
  const over = ongoing.filter((b) => isOver(b, today));
  return {
    ongoing: sortOngoing(ongoing.filter((b) => !isOver(b, today))),
    ended: over.length === 0 ? ended : [...over.filter((b) => b.filled > 0), ...ended.filter((b) => !over.some((o) => o.id === b.id))],
  };
}

type Page = { ongoing: BoardSummary[]; ended: BoardSummary[]; next: string | null };
/** 끝난 것의 순서: 시작하는 날이 늦은 것이 먼저, 같으면 id가 큰 것이 먼저다. 서버와 같다. */
const after = (a: BoardSummary, b: BoardSummary) => a.startDate < b.startDate || (a.startDate === b.startDate && a.id < b.id);
/**
 * 첫 묶음을 새로 받았을 때 이미 내려가며 받아 둔 뒤쪽을 버리지 않는다. 다른 화면에 다녀와도 보던 자리가 그대로다.
 */
export function mergeFirstPage(now: Page | null, fresh: Page): Page {
  const last = fresh.ended[fresh.ended.length - 1];
  if (!now || !fresh.next || !last) return fresh;
  const tail = now.ended.filter((b) => after(b, last));
  // 그사이 끝난 긴 것은 시작한 날이 일러서 첫 묶음보다 뒤에 온다. 받아 둔 뒤쪽에는 없으므로 첫 묶음 끝부터 다시 받는다
  const moved = now.ongoing.some((b) => after(b, last) && !fresh.ongoing.some((x) => x.id === b.id));
  return tail.length === 0 || moved ? fresh : { ...fresh, ended: [...fresh.ended, ...tail], next: now.next };
}

export type ArchiveTab = 'all' | 'video' | 'board';
export type ArchiveItem =
  | { kind: 'video'; id: string; day: string; result: SavedResult }
  | { kind: 'board'; id: string; day: string; board: BoardSummary };
export const keyOf = (item: Pick<ArchiveItem, 'kind' | 'id'>) => `${item.kind}:${item.id}`;

/** 러닝한 날(기기 시간대). 저장된 값은 UTC라 그대로 자르면 아침 러닝이 전날로 보인다. */
export function runDay(iso: string): string {
  const d = new Date(iso);
  if (iso.length <= 10 || Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * 내 영상과 끝난 러너리즈를 최신순으로 한 줄기로 만든다.
 * 러너리즈를 아직 다 받지 못했으면(more) 받은 데까지만 섞는다. 나중에 받은 것이 이미 본 자리 위에 끼어들지 않게 한다.
 */
export function archiveItems({ videos, boards, tab, more }: {
  videos: SavedResult[]; boards: BoardSummary[]; tab: ArchiveTab; more: boolean;
}): ArchiveItem[] {
  const v: ArchiveItem[] = tab === 'board' ? [] : videos.map((result) => ({ kind: 'video', id: result.id, day: runDay(result.runDate), result }));
  const b: ArchiveItem[] = tab === 'video' ? [] : boards.map((board) => ({ kind: 'board', id: board.id, day: board.startDate, board }));
  const until = tab === 'all' && more && boards.length > 0 ? boards[boards.length - 1].startDate : '';
  // 같은 날이면 원래 순서를 지킨다(Array.sort는 순서가 안정적이다)
  return [...b, ...v].filter((x) => x.day >= until).sort((x, y) => (x.day < y.day ? 1 : x.day > y.day ? -1 : 0));
}

export type ArchiveRow =
  | { type: 'tabs' }
  | { type: 'notice' }
  | { type: 'month'; key: string; title: string; count: number | null }
  | { type: 'pair'; key: string; items: ArchiveItem[] }
  | { type: 'end' };

/** 달마다 제목 한 줄과 두 개씩 묶은 줄. 뒤가 더 남은 마지막 달은 개수를 아직 모른다. */
export function archiveRows(items: ArchiveItem[], more: boolean): ArchiveRow[] {
  const months = new Map<string, ArchiveItem[]>();
  for (const item of items) {
    const month = item.day.slice(0, 7);
    months.set(month, [...(months.get(month) ?? []), item]);
  }
  const rows: ArchiveRow[] = [];
  [...months].forEach(([month, list], i) => {
    rows.push({ type: 'month', key: month, title: monthText(month), count: more && i === months.size - 1 ? null : list.length });
    for (let n = 0; n < list.length; n += 2) rows.push({ type: 'pair', key: keyOf(list[n]), items: list.slice(n, n + 2) });
  });
  return rows;
}

/** 삭제한 뒤 토스트의 글. 지워지는 범위가 달라서 나눈다. */
export function deletedText(items: Pick<ArchiveItem, 'kind'>[]): string {
  const videos = items.filter((x) => x.kind === 'video').length;
  if (videos === items.length) return `영상 ${videos}개 삭제됨`;
  return videos === 0 ? `내 목록에서 ${items.length}개 삭제됨` : `${items.length}개 삭제됨`;
}

/** 초대받은 화면의 상태 글. 함께하는 사람 수는 보이지 않는다(FRD §3). */
export function inviteStatus(b: Period & { filled: number; closed: boolean }, today: string): string {
  if (notStarted(b, today)) return `${dayText(b.startDate)} 시작`;
  const filled = b.filled > 0 ? `${b.filled}명 올림` : '첫 러닝 기다리는 중';
  return b.closed ? filled : `${filled} · ${untilText(b.endDate, today)}`;
}

/** `한강 러너들로`, `12월 모임으로`. 받침이 없거나 ㄹ이면 `로`, 한글로 끝나지 않으면 `(으)로`다. */
export function directionJosa(word: string): string {
  const code = word.trim().charCodeAt(word.trim().length - 1) - 0xac00;
  if (!(code >= 0 && code < 11172)) return '(으)로';
  const last = code % 28;
  return last === 0 || last === 8 ? '로' : '으로';
}

/** 초대에 쓰는 이름과 기간. */
export const inviteName = (b: Period & { name: string | null }, today: string) => `${boardName(b, today)}${periodBeside(b, today)}`;

/** 받는 사람에게 보내는 글(FRD §3 보내는 것). */
export const inviteMessage = (b: Period & { id: string; name: string | null }, today: string) => [
  '러너리즈 초대가 왔어요',
  INTRO,
  inviteName(b, today),
  '',
  "링크가 안 열리면 이 메시지를 복사해 Runary 보관함의 '복사한 초대 붙여 넣기'를 눌러 주세요.",
  `runary://drawing/invite/${b.id}`,
].join('\n');

/** 달력 한 장의 42일(여섯 줄). 앞뒤 달의 날도 채워서 달마다 높이가 같다. */
export function calendarDays(month: string): string[] {
  const first = `${month}-01`;
  const start = addDays(first, -weekdayOf(first));
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}
export function addMonths(month: string, n: number): string {
  const d = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}
