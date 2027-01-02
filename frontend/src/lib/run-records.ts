import { sundayOf } from '@/lib/diary';
import { mapSegments } from '@/lib/tracking-map';
import type { RunPoint, RunSummary } from '../../modules/run-tracking/src/RunTracking';

// FRD: internal-run-tracking §1-3 러닝 탭의 측정과 기록
// 러닝 탭의 기록 목록이 쓰는 계산. 묶기, 기간 거르기, 직전 기록과 앞 기간 비교.
// 요약과 비교는 완료한 기록만 쓰고, 목록에는 이어서 달릴 수 있는 기록도 함께 둔다.

export type RecordPeriod = { kind: 'all' } | { kind: 'month'; year: number; month: number } | { kind: 'year'; year: number };
export type RecordStats = { count: number; distance: number; pace: number | null; heart: number | null };
export type RecordComparison = { pace: number | null; heart: number | null };
/** 제목이 null이면 묶음 제목을 보이지 않는다. 횟수와 거리는 완료한 기록만 센다. */
export type RecordGroup = { key: string; title: string | null; count: number; distance: number; runs: RunSummary[] };

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

const dateOf = (run: RunSummary) => new Date(run.started * 1000);
const finitePositive = (value?: number | null) => (value != null && Number.isFinite(value) && value > 0 ? value : null);

/** 기록 한 건의 평균 페이스(초/km). 저장된 값이 없으면 운동 시간과 거리로 구한다. */
export function runPaceSeconds(run: RunSummary): number | null {
  const stored = finitePositive(run.averagePace);
  if (stored) return stored;
  const km = run.distance / 1000;
  return km > 0 && run.duration > 0 ? run.duration / km : null;
}
export function runHeart(run: RunSummary): number | null {
  return finitePositive(run.averageHeartRate);
}

export function sortRecords(runs: RunSummary[]): RunSummary[] {
  return [...runs].sort((a, b) => b.started - a.started);
}
export function inPeriod(run: RunSummary, period: RecordPeriod): boolean {
  if (period.kind === 'all') return true;
  const date = dateOf(run);
  if (date.getFullYear() !== period.year) return false;
  return period.kind === 'year' || date.getMonth() + 1 === period.month;
}
export function previousPeriod(period: RecordPeriod): RecordPeriod | null {
  if (period.kind === 'all') return null;
  if (period.kind === 'year') return { kind: 'year', year: period.year - 1 };
  return period.month === 1 ? { kind: 'month', year: period.year - 1, month: 12 } : { kind: 'month', year: period.year, month: period.month - 1 };
}

/**
 * 평균 페이스는 거리가 있는 기록의 운동 시간 합 ÷ 거리 합, 평균 심박은 심박이 있는 기록의 평균이다.
 * GPS가 잡히지 않아 거리가 0인 기록의 시간을 더하면 페이스가 실제보다 느려지므로 페이스에서는 뺀다.
 */
export function periodStats(runs: RunSummary[]): RecordStats {
  const done = runs.filter(run => run.status === 'completed');
  const distance = done.reduce((sum, run) => sum + Math.max(0, run.distance), 0);
  const moved = done.filter(run => run.distance > 0 && run.duration > 0);
  const movedDistance = moved.reduce((sum, run) => sum + run.distance, 0);
  const movedDuration = moved.reduce((sum, run) => sum + run.duration, 0);
  const hearts = done.map(runHeart).filter((value): value is number => value != null);
  return {
    count: done.length,
    distance,
    pace: movedDistance > 0 ? movedDuration / (movedDistance / 1000) : null,
    heart: hearts.length ? hearts.reduce((sum, value) => sum + value, 0) / hearts.length : null,
  };
}

// 차이는 "앞 - 지금"이다. 페이스는 양수면 빨라졌고, 심박은 양수면 낮아졌다.
// 화면에 보이는 반올림 값끼리 빼서 표시와 계산이 어긋나지 않게 한다.
const difference = (before: number | null, now: number | null) => (before == null || now == null ? null : Math.round(before) - Math.round(now));

/** 전체 보기: 가장 최근 완료 기록을 바로 앞 완료 기록과 비교한다. 심박은 둘 다 있을 때만. */
export function compareLatest(runs: RunSummary[]): { latest: RunSummary | null } & RecordComparison {
  const done = sortRecords(runs).filter(run => run.status === 'completed');
  const [latest, before] = done;
  if (!latest) return { latest: null, pace: null, heart: null };
  if (!before) return { latest, pace: null, heart: null };
  return { latest, pace: difference(runPaceSeconds(before), runPaceSeconds(latest)), heart: difference(runHeart(before), runHeart(latest)) };
}

/** 기간 보기: 그 기간 평균을 바로 앞 기간 평균과 비교한다. 앞 기간에 완료 기록이 없으면 비교하지 않는다. */
export function comparePeriod(runs: RunSummary[], period: RecordPeriod): { stats: RecordStats; previous: RecordStats | null } & RecordComparison {
  const stats = periodStats(runs.filter(run => inPeriod(run, period)));
  const before = previousPeriod(period);
  const previous = before ? periodStats(runs.filter(run => inPeriod(run, before))) : null;
  if (!previous || !previous.count) return { stats, previous: null, pace: null, heart: null };
  return { stats, previous, pace: difference(previous.pace, stats.pace), heart: difference(previous.heart, stats.heart) };
}

const WEEK_TITLES = ['이번 주', '지난주', '2주 전', '3주 전'];
/**
 * 최신순으로 묶는다. 최근 4주는 한 주씩, 그 앞은 달마다다. 4주가 달 중간에서 시작하면 그 달의 앞부분은 `12월 1일 ~ 5일`이다.
 * 한 주는 일요일에 시작해 다이어리의 최근 4주와 맞는다. 기간을 고른 뒤 달 하나만 남으면 요약과 같은 내용이라 제목을 뺀다.
 */
export function groupRecords(runs: RunSummary[], period: RecordPeriod, now: Date): RecordGroup[] {
  const sunday = sundayOf(now);
  const starts = WEEK_TITLES.map((_, back) => new Date(sunday.getFullYear(), sunday.getMonth(), sunday.getDate() - back * 7));
  const first = starts[starts.length - 1];
  const groups: RecordGroup[] = [];
  for (const run of sortRecords(runs.filter(item => inPeriod(item, period)))) {
    const date = dateOf(run);
    const year = date.getFullYear(), month = date.getMonth() + 1;
    const week = starts.findIndex(start => date >= start);
    const rest = week < 0 && year === first.getFullYear() && month === first.getMonth() + 1;
    const key = week >= 0 ? `week-${week}` : `${year}-${String(month).padStart(2, '0')}`;
    let group = groups[groups.length - 1];
    if (group?.key !== key) {
      const title = week >= 0 ? WEEK_TITLES[week]
        : rest ? `${month}월 1일${first.getDate() > 2 ? ` ~ ${first.getDate() - 1}일` : ''}`
        : year === now.getFullYear() ? `${month}월` : `${year}년 ${month}월`;
      group = { key, title, count: 0, distance: 0, runs: [] };
      groups.push(group);
    }
    group.runs.push(run);
    if (run.status === 'completed') { group.count += 1; group.distance += Math.max(0, run.distance); }
  }
  if (period.kind !== 'all' && groups.length === 1 && !groups[0].key.startsWith('week')) groups[0].title = null;
  return groups;
}
/** 묶음 제목 옆의 횟수와 거리 합. 완료한 기록만 센다. */
export const groupTotal = (group: { count: number; distance: number }) => `${group.count}번 · ${(group.distance / 1000).toFixed(2)}km`;
export const samePeriod = (a: RecordPeriod, b: RecordPeriod) => JSON.stringify(a) === JSON.stringify(b);

/** 기간 시트에 보일 연도와 달별 횟수. 요약과 같이 완료한 기록만 센다. 기록이 있는 해만, 최근 해부터. */
export function periodOptions(runs: RunSummary[]): { year: number; count: number; distance: number; months: number[] }[] {
  const byYear = new Map<number, number[]>();
  const distances = new Map<number, number>();
  for (const run of runs) {
    if (run.status !== 'completed') continue;
    const date = dateOf(run);
    const months = byYear.get(date.getFullYear()) ?? Array<number>(12).fill(0);
    months[date.getMonth()] += 1;
    byYear.set(date.getFullYear(), months);
    distances.set(date.getFullYear(), (distances.get(date.getFullYear()) ?? 0) + Math.max(0, run.distance));
  }
  return [...byYear.entries()].sort((a, b) => b[0] - a[0]).map(([year, months]) => ({ year, count: months.reduce((a, b) => a + b, 0), distance: distances.get(year) ?? 0, months }));
}

export function periodLabel(period: RecordPeriod): string {
  if (period.kind === 'all') return '전체 기록';
  return period.kind === 'year' ? `${period.year}년` : `${period.year}년 ${period.month}월`;
}
export function previousLabel(period: RecordPeriod): string | null {
  const before = previousPeriod(period);
  if (!before || before.kind === 'all') return null;
  return before.kind === 'year' ? `${before.year}년` : `${before.month}월`;
}
export function recordDate(run: RunSummary): string {
  const date = dateOf(run);
  return `${date.getMonth() + 1}월 ${date.getDate()}일 ${WEEKDAYS[date.getDay()]}`;
}

export function paceChange(seconds: number | null): { text: string; better: boolean } | null {
  if (seconds == null) return null;
  if (seconds === 0) return { text: '같음', better: false };
  const size = Math.abs(seconds);
  const amount = size >= 60 ? `${Math.floor(size / 60)}분${size % 60 ? ` ${size % 60}초` : ''}` : `${size}초`;
  return seconds > 0 ? { text: `${amount} 빨라짐`, better: true } : { text: `${amount} 느려짐`, better: false };
}
export function heartChange(beats: number | null): { text: string; better: boolean } | null {
  if (beats == null) return null;
  if (beats === 0) return { text: '같음', better: false };
  return beats > 0 ? { text: `${beats} 낮아짐`, better: true } : { text: `${-beats} 높아짐`, better: false };
}

/** 썸네일을 다시 그려야 하는지 가르는 키. 이어 달려서 상태나 거리가 바뀌면 새로 읽는다. */
export function recordShapeKey(run: RunSummary): string {
  return `${run.id}:${run.status}:${Math.round(run.distance)}`;
}
/** 네이티브 routeShape의 [위도, 경도, 구간]을 경로 점으로 바꾼다. */
export function shapePoints(rows: number[][]): RunPoint[] {
  return rows.filter(row => row.length >= 3).map(([latitude, longitude, segment]) => ({ latitude, longitude, segment, time: 0 }));
}

/** 목록의 작은 경로 모양. 북쪽이 위, 구간마다 선을 끊는다. 좌표가 모자라면 빈 문자열. */
export function recordShapePath(points: RunPoint[], size = 44, padding = 9): string {
  const segments = mapSegments(points).filter(segment => segment.length > 1);
  const all = segments.flat();
  if (all.length < 2) return '';
  const cos = Math.cos(all[0].latitude * Math.PI / 180);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of all) {
    const x = p.longitude * cos, y = -p.latitude;
    minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  const span = Math.max(maxX - minX, maxY - minY, 1e-6);
  const scale = (size - padding * 2) / span;
  const offsetX = (size - (maxX - minX) * scale) / 2, offsetY = (size - (maxY - minY) * scale) / 2;
  return segments.map(segment => segment.map((p, index) => {
    const x = offsetX + (p.longitude * cos - minX) * scale, y = offsetY + (-p.latitude - minY) * scale;
    return `${index ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
  }).join('')).join('');
}
