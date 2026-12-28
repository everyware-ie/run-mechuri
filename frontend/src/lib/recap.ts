import type { RecapRun } from '../../modules/health-kit-bridge/src/HealthKitBridge.types';

import { dayKey } from './diary';

// FRD: docs/specs/frd/running-recap.md §1~§7. 화면 문구는 여기서 만들지 않는다.

export type Period = '새벽' | '아침' | '낮' | '저녁' | '밤';
export type Modifier = '꾸준한' | '멀리 가는' | '부지런한' | '나만의 속도로 달리는';
export type MonthTotal = { distanceMeters: number; runs: number; durationSeconds: number };

export type Recap = {
  /** §1 집계 마지막 날짜 (YYYY-MM-DD) */
  asOfDate: string;
  /** §2 카드 1. runsWithDistance로 "집계한 건수"를 표시한다. indoorRuns는 실내 러닝만 있을 때(E3)의 카드 5에 쓴다 */
  totals: { runs: number; days: number; distanceMeters: number; durationSeconds: number; runsWithDistance: number; paceSecPerKm: number | null; indoorRuns: number };
  /** §2 뛴 날(YYYY-MM-DD, 오름차순). 경로가 없을 때(E3) 카드 5·7의 달력에 쓴다 */
  runDays: string[];
  /** §2 월별 그래프. 0이 1월 */
  monthly: MonthTotal[];
  /** §2 최장 연속 주. startDate는 그 기간의 첫 러닝 날짜 */
  streak: { weeks: number; startDate: string };
  /** §3 카드 2. 뛴 달이 하나면 null(카드 건너뜀). month는 1~12 */
  topMonth: { month: number; distanceMeters: number; frequent?: { month: number; days: number } } | null;
  /** §4 카드 3. 3건 미만이면 null. weekday는 0이 월요일 */
  when: { weekday: number; hour: number; period: Period; weekdayCounts: number[]; hourCounts: number[] } | null;
  /** §5 카드 4. times는 내림, ratio는 동그라미 채우기용 */
  distanceMetaphor: { unit: 'full' | 'half' | '5k'; unitMeters: number; times: number; ratio: number };
  /** §6 카드 6. 3건 미만이면 period 없음 */
  runnerType: { modifier: Modifier; period: Period | null };
  /** 한 번에 가장 멀리 달린 거리. §6 '멀리 가는'의 근거로 보여 준다 */
  longestMeters: number;
  /** §7 카드 5. 기록이 1건이면 첫 러닝만 */
  featured: { firstId: string; longestId: string | null };
};

/** 리캡 PRD: 2026 러닝 리캡. 홈 배너와 조회 연도가 함께 바뀐다 */
export const RECAP_YEAR = 2026;

const FULL = 42195;
const HALF = 21097.5;
const DAY_MS = 86400000;

/** §4 시간대 이름 표 */
export function periodOf(hour: number): Period {
  if (hour >= 4 && hour < 7) return '새벽';
  if (hour >= 7 && hour < 10) return '아침';
  if (hour >= 10 && hour < 17) return '낮';
  if (hour >= 17 && hour < 21) return '저녁';
  return '밤';
}

/** 가장 큰 값의 인덱스. 동률이면 앞쪽(먼저 온 달, 이른 시간). */
const argmax = (values: number[]) => values.reduce((best, v, i) => (v > values[best] ? i : best), 0);

const mondayKey = (d: Date) => dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)));

export function buildRecap(input: RecapRun[], year: number, asOf: Date): Recap | null {
  const runs = [...new Map(input.map(r => [r.id, r])).values()]
    .map(r => ({ ...r, start: new Date(r.date) }))
    .sort((a, b) => a.start.getTime() - b.start.getTime());
  if (runs.length === 0) return null;

  // §2 합계와 월별
  const hasDistance = runs.filter(r => r.distanceMeters != null && r.distanceMeters > 0);
  const paced = hasDistance.filter(r => r.durationSeconds > 0);
  const pacedMeters = paced.reduce((s, r) => s + r.distanceMeters!, 0);
  const days = new Set(runs.map(r => dayKey(r.start)));
  const monthly: MonthTotal[] = Array.from({ length: 12 }, () => ({ distanceMeters: 0, runs: 0, durationSeconds: 0 }));
  const monthDays = Array.from({ length: 12 }, () => new Set<string>());
  for (const r of runs) {
    const m = r.start.getMonth();
    monthly[m].runs += 1;
    monthly[m].distanceMeters += r.distanceMeters ?? 0;
    monthly[m].durationSeconds += r.durationSeconds;
    monthDays[m].add(dayKey(r.start));
  }

  // §2 최장 연속 주: 월요일 날짜로 주를 묶고, 7일 간격으로 이어지는 가장 긴 구간. 동률이면 먼저 온 구간
  const weekFirstRun = new Map<string, string>();
  for (const r of runs) if (!weekFirstRun.has(mondayKey(r.start))) weekFirstRun.set(mondayKey(r.start), dayKey(r.start));
  const weeks = [...weekFirstRun.keys()];
  let streak = { weeks: 1, startDate: weekFirstRun.get(weeks[0])! };
  for (let i = 0, start = 0; i < weeks.length; i++) {
    const gap = i === 0 ? 0 : Math.round((Date.parse(weeks[i]) - Date.parse(weeks[i - 1])) / DAY_MS);
    if (gap !== 7) start = i;
    if (i - start + 1 > streak.weeks) streak = { weeks: i - start + 1, startDate: weekFirstRun.get(weeks[start])! };
  }

  // §3 가장 많이 달린 달
  const activeMonths = monthly.filter(m => m.runs > 0).length;
  const byDistance = argmax(monthly.map(m => m.distanceMeters));
  const byDays = argmax(monthDays.map(d => d.size));
  // 거리가 있는 달이 없으면 "가장 멀리 달린 달"을 정할 수 없어 카드 2를 건너뛴다
  const topMonth = activeMonths < 2 || monthly[byDistance].distanceMeters === 0 ? null : {
    month: byDistance + 1,
    distanceMeters: monthly[byDistance].distanceMeters,
    ...(byDays !== byDistance && { frequent: { month: byDays + 1, days: monthDays[byDays].size } }),
  };

  // §4 언제 달렸나
  let when: Recap['when'] = null;
  if (runs.length >= 3) {
    const weekdayCounts = Array(7).fill(0);
    const weekdayMeters = Array(7).fill(0);
    const hourCounts = Array(24).fill(0);
    for (const r of runs) {
      const wd = (r.start.getDay() + 6) % 7;
      weekdayCounts[wd] += 1;
      weekdayMeters[wd] += r.distanceMeters ?? 0;
      hourCounts[r.start.getHours()] += 1;
    }
    // 횟수 → 거리 → 월요일에 가까운 순. 인덱스 0이 월요일이라 argmax의 동률 규칙과 같다
    const weekday = weekdayCounts.reduce((best, c, i) =>
      c > weekdayCounts[best] || (c === weekdayCounts[best] && weekdayMeters[i] > weekdayMeters[best]) ? i : best, 0);
    const hour = argmax(hourCounts);
    when = { weekday, hour, period: periodOf(hour), weekdayCounts, hourCounts };
  }

  // §5 거리 비유
  const total = hasDistance.reduce((s, r) => s + r.distanceMeters!, 0);
  const unit = total >= FULL ? 'full' : total >= HALF ? 'half' : '5k';
  const unitMeters = { full: FULL, half: HALF, '5k': 5000 }[unit];
  const ratio = total / unitMeters;

  // §6 러너 유형: 위에서부터 먼저 맞는 하나
  const modifier: Modifier =
    streak.weeks >= 8 ? '꾸준한'
    : hasDistance.some(r => r.distanceMeters! >= 21100) ? '멀리 가는'
    : days.size >= 100 ? '부지런한'
    : '나만의 속도로 달리는';

  // §7 대표 기록: 가장 먼 러닝(동률이면 먼저 뛴 날). 1건이면 첫 러닝만
  const longest = hasDistance.reduce<(typeof hasDistance)[number] | null>((best, r) => (!best || r.distanceMeters! > best.distanceMeters! ? r : best), null);

  const yearEnd = new Date(year, 11, 31);
  return {
    asOfDate: dayKey(asOf < yearEnd ? asOf : yearEnd),
    totals: {
      runs: runs.length,
      days: days.size,
      distanceMeters: total,
      durationSeconds: runs.reduce((s, r) => s + r.durationSeconds, 0),
      runsWithDistance: hasDistance.length,
      indoorRuns: runs.filter(r => r.isIndoor).length,
      paceSecPerKm: pacedMeters > 0 ? paced.reduce((s, r) => s + r.durationSeconds, 0) / (pacedMeters / 1000) : null,
    },
    runDays: [...days].sort(),
    monthly,
    streak,
    topMonth,
    when,
    distanceMetaphor: { unit, unitMeters, times: Math.floor(ratio), ratio },
    runnerType: { modifier, period: when?.period ?? null },
    longestMeters: longest?.distanceMeters ?? 0,
    featured: { firstId: runs[0].id, longestId: runs.length > 1 ? longest?.id ?? null : null },
  };
}

export type RecapSource = { id: string; name: string; runs: RecapRun[]; count: number; meters: number };

const APPLE = 'com.apple.health';
const RUNARY = 'com.mechuri.runmechuri';

/**
 * FRD §1 집계 범위: 기록을 저장한 앱별로 묶는다. 기록이 많은 앱부터, 동률이면 거리가 긴 앱부터.
 * Apple 운동 기록은 기기마다 'com.apple.health.<기기 ID>'로 갈라져 하나로 묶는다.
 * sourceId가 없는 빌드(62)의 기록은 한 묶음이 된다.
 */
export function groupBySource(runs: RecapRun[]): RecapSource[] {
  const groups = new Map<string, RecapSource>();
  for (const r of runs) {
    const raw = r.sourceId ?? '';
    // 러너리 워치 앱('.watch')도 러너리로 본다
    const id = raw.startsWith(APPLE) ? APPLE : raw.startsWith(RUNARY) ? RUNARY : raw;
    const name = id === APPLE ? 'Apple 피트니스' : id === RUNARY ? 'Runary' : (r.sourceName || '알 수 없는 앱');
    const g = groups.get(id) ?? { id, name, runs: [], count: 0, meters: 0 };
    g.runs.push(r);
    g.count += 1;
    g.meters += r.distanceMeters ?? 0;
    groups.set(id, g);
  }
  return [...groups.values()].sort((a, b) => b.count - a.count || b.meters - a.meters);
}
