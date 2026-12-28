import type { RecapRun } from '../../modules/health-kit-bridge/src/HealthKitBridge.types';

import { buildRecap, groupBySource } from './recap';
import { SAMPLE_RECAP as s } from './recap-sample';

// 기기 현지 시간 기준(FRD §1). 시간대와 무관하게 돌도록 현지 시각으로 만든다.
let seq = 0;
const run = (m: number, d: number, km: number | null, opts: { h?: number; min?: number; indoor?: boolean } = {}): RecapRun => ({
  id: `run-${++seq}`,
  date: new Date(2026, m - 1, d, opts.h ?? 7).toISOString(),
  distanceMeters: km === null ? null : km * 1000,
  durationSeconds: (opts.min ?? (km ?? 5) * 6) * 60,
  isIndoor: opts.indoor ?? false,
});
const asOf = new Date(2026, 11, 26, 12);
const build = (runs: RecapRun[]) => buildRecap(runs, 2026, asOf)!;

test('no runs gives no recap (E1)', () => {
  expect(buildRecap([], 2026, asOf)).toBeNull();
});

describe('§2 totals', () => {
  test('two runs on one day are 2 runs and 1 day', () => {
    const r = build([run(3, 2, 5, { h: 7 }), run(3, 2, 3, { h: 20 }), run(3, 4, 4)]);
    expect(r.totals).toMatchObject({ runs: 3, days: 2, distanceMeters: 12000 });
    expect(r.runDays).toEqual(['2026-03-02', '2026-03-04']);
  });

  test('a run with no distance counts as a run but not in distance or pace', () => {
    const r = build([run(1, 4, 10, { min: 60 }), run(1, 5, null, { min: 30, indoor: true })]);
    expect(r.totals).toMatchObject({ runs: 2, distanceMeters: 10000, runsWithDistance: 1, durationSeconds: 90 * 60, indoorRuns: 1 });
    expect(r.totals.paceSecPerKm).toBe(360);
  });

  test('same health record id is counted once', () => {
    const a = run(1, 4, 5);
    expect(build([a, { ...a }]).totals.runs).toBe(1);
  });

  test('monthly has 12 months with distance, runs and time', () => {
    const r = build([run(5, 1, 10, { min: 60 }), run(5, 20, 5, { min: 30 })]);
    expect(r.monthly).toHaveLength(12);
    expect(r.monthly[4]).toEqual({ distanceMeters: 15000, runs: 2, durationSeconds: 5400 });
    expect(r.monthly[0]).toEqual({ distanceMeters: 0, runs: 0, durationSeconds: 0 });
  });

  test('aggregation date is today, capped at Dec 31', () => {
    expect(build([run(1, 4, 5)]).asOfDate).toBe('2026-12-26');
    expect(buildRecap([run(1, 4, 5)], 2026, new Date(2027, 0, 2))!.asOfDate).toBe('2026-12-31');
  });
});

describe('§2 longest weekly streak', () => {
  test('weeks run Monday to Sunday; Sunday and next Monday are consecutive weeks', () => {
    // 2026-03-01 is a Sunday, 03-02 Monday
    const r = build([run(3, 1, 5), run(3, 2, 5), run(3, 9, 5), run(3, 23, 5)]);
    expect(r.streak).toEqual({ weeks: 3, startDate: '2026-03-01' });
  });

  test('on a tie the earlier streak wins', () => {
    const r = build([run(1, 5, 5), run(1, 12, 5), run(6, 1, 5), run(6, 8, 5)]);
    expect(r.streak).toEqual({ weeks: 2, startDate: '2026-01-05' });
  });

  test('a single week is a 1-week streak', () => {
    expect(build([run(4, 7, 5), run(4, 9, 5)]).streak).toEqual({ weeks: 1, startDate: '2026-04-07' });
  });
});

describe('§3 top month', () => {
  test('longest-distance month, plus the most-days month when different', () => {
    const r = build([run(4, 1, 3), run(4, 2, 3), run(4, 3, 3), run(5, 1, 20), run(5, 2, 20)]);
    expect(r.topMonth).toEqual({ month: 5, distanceMeters: 40000, frequent: { month: 4, days: 3 } });
  });

  test('frequent is omitted when it is the same month; ties go to the earlier month', () => {
    const r = build([run(2, 1, 10), run(2, 2, 10), run(7, 1, 10), run(7, 2, 10)]);
    expect(r.topMonth).toEqual({ month: 2, distanceMeters: 20000 });
  });

  test('only one month with runs skips the card', () => {
    expect(build([run(4, 1, 3), run(4, 2, 3)]).topMonth).toBeNull();
  });
});

describe('§4 when', () => {
  test('fewer than 3 runs skips the card', () => {
    expect(build([run(1, 3, 5), run(1, 10, 5)]).when).toBeNull();
  });

  test('most frequent weekday and hour with counts', () => {
    // 2026-01-03, 01-10, 01-17 are Saturdays; 01-05 is Monday
    const r = build([run(1, 3, 5, { h: 6 }), run(1, 10, 5, { h: 6 }), run(1, 17, 5, { h: 19 }), run(1, 5, 5, { h: 6 })]);
    expect(r.when).toMatchObject({ weekday: 5, hour: 6, period: '새벽' });
    expect(r.when!.weekdayCounts).toEqual([1, 0, 0, 0, 0, 3, 0]);
    expect(r.when!.hourCounts[6]).toBe(3);
  });

  test('weekday tie: longer distance, then closer to Monday', () => {
    // Tue 01-06, Wed 01-07: same count; Wed has more distance
    expect(build([run(1, 6, 5), run(1, 7, 8), run(1, 13, 5), run(1, 14, 5)]).when!.weekday).toBe(2);
    // same count and distance: Tuesday (closer to Monday)
    expect(build([run(1, 6, 5), run(1, 7, 5), run(1, 13, 5), run(1, 14, 5)]).when!.weekday).toBe(1);
  });

  test('hour tie goes to the earlier hour; period names follow the table', () => {
    const r = build([run(1, 3, 5, { h: 21 }), run(1, 4, 5, { h: 4 }), run(1, 5, 5, { h: 21 }), run(1, 6, 5, { h: 4 })]);
    expect(r.when).toMatchObject({ hour: 4, period: '새벽' });
    const at = (h: number) => build([run(2, 1, 5, { h }), run(2, 2, 5, { h }), run(2, 3, 5, { h })]).when!.period;
    expect([3, 6, 7, 9, 10, 16, 17, 20, 21, 23].map(at)).toEqual(['밤', '새벽', '아침', '아침', '낮', '낮', '저녁', '저녁', '밤', '밤']);
  });
});

describe('§5 distance metaphor', () => {
  test('full marathons, rounded down', () => {
    // 614 km / 42.195 = 14.55
    const runs = Array.from({ length: 10 }, (_, i) => run(1 + i, 1, 61.4));
    expect(build(runs).distanceMetaphor).toMatchObject({ unit: 'full', times: 14 });
    expect(build(runs).distanceMetaphor.ratio).toBeCloseTo(14.55, 2);
  });

  test('under a full marathon: half, then 5 km', () => {
    expect(build([run(1, 1, 30)]).distanceMetaphor).toMatchObject({ unit: 'half', times: 1 });
    expect(build([run(1, 1, 12)]).distanceMetaphor).toMatchObject({ unit: '5k', times: 2 });
  });
});

describe('§6 runner type', () => {
  const weekly = (weeks: number) => Array.from({ length: weeks }, (_, i) => run(3, 2 + i * 7, 5, { h: 6 }));

  test('8+ week streak is 꾸준한, with the period name', () => {
    expect(build(weekly(8)).runnerType).toEqual({ modifier: '꾸준한', period: '새벽' });
  });

  test('a half marathon in one go is 멀리 가는 when the streak is short', () => {
    expect(build([...weekly(7), run(10, 18, 21.1, { h: 6 })]).runnerType.modifier).toBe('멀리 가는');
  });

  test('100+ days is 부지런한', () => {
    // every other week, Mon-Thu from 2026-01-05: 26 weeks x 4 days = 104 days, streak 1
    const runs = Array.from({ length: 104 }, (_, i) => run(1, 5 + Math.floor(i / 4) * 14 + (i % 4), 3));
    const r = build(runs);
    expect(r.totals.days).toBe(104);
    expect(r.streak!.weeks).toBe(1);
    expect(r.runnerType.modifier).toBe('부지런한');
  });

  test('otherwise 나만의 속도로 달리는; under 3 runs drops the period name', () => {
    expect(build([run(1, 4, 5), run(2, 4, 5)]).runnerType).toEqual({ modifier: '나만의 속도로 달리는', period: null });
  });
});

describe('§7 featured run', () => {
  test('longest run by default, earlier one on a tie, and the first run', () => {
    const first = run(1, 4, 5);
    const longest = run(10, 18, 15.2);
    const r = build([run(12, 1, 15.2), longest, first]);
    expect(r.featured).toEqual({ firstId: first.id, longestId: longest.id });
  });

  test('a single run is used only as the first run', () => {
    const only = run(11, 9, 5.2);
    expect(build([only]).featured).toEqual({ firstId: only.id, longestId: null });
  });

  test('runs without distance are never the longest', () => {
    const first = run(1, 4, null, { indoor: true });
    const r = build([first, run(2, 4, null, { indoor: true })]);
    expect(r.featured).toEqual({ firstId: first.id, longestId: null });
  });
});

test('the sample recap adds up (monthly, weekday and hour counts match the totals)', () => {
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  expect(sum(s.monthly.map(m => m.distanceMeters))).toBe(s.totals.distanceMeters);
  expect(sum(s.monthly.map(m => m.runs))).toBe(s.totals.runs);
  expect(sum(s.when!.weekdayCounts)).toBe(s.totals.runs);
  expect(sum(s.when!.hourCounts)).toBe(s.totals.runs);
});

test('거리가 있는 기록이 없으면 가장 멀리 달린 달을 정하지 않는다', () => {
  const runs = [3, 4].map(m => ({ id: `n${m}`, date: new Date(2026, m - 1, 5, 7).toISOString(), distanceMeters: null, durationSeconds: 1800, isIndoor: true }));
  expect(buildRecap(runs, 2026, new Date(2026, 11, 26))!.topMonth).toBeNull();
});

describe('groupBySource (FRD §1 쓸 앱 고르기)', () => {
  const src = (sourceId: string | undefined, km: number, sourceName = '') => ({ ...run(3, 1, km), sourceId, sourceName });

  it('Apple 기기별 출처와 러너리 워치를 하나로 묶고, 기록이 많은 앱부터 준다', () => {
    const groups = groupBySource([
      src('com.apple.health.AAA', 5), src('com.apple.health.BBB', 10),
      src('com.nike.nikeplus-gps', 7, 'Nike Run Club'),
      src('com.mechuri.runmechuri', 3), src('com.mechuri.runmechuri.watch', 4), src('com.mechuri.runmechuri', 1),
    ]);
    expect(groups.map(g => [g.name, g.count, g.meters])).toEqual([
      ['Runary', 3, 8000], ['Apple 피트니스', 2, 15000], ['Nike Run Club', 1, 7000],
    ]);
  });

  it('횟수가 같으면 거리가 긴 앱이 먼저다', () => {
    expect(groupBySource([src('a', 3, 'A'), src('b', 9, 'B')]).map(g => g.name)).toEqual(['B', 'A']);
  });

  it('출처가 없는 기록(62번 빌드)은 한 묶음이다', () => {
    expect(groupBySource([src(undefined, 3), src(undefined, 4)])).toHaveLength(1);
  });
});
