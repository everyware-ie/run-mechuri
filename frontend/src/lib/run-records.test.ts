import type { RunSummary } from '../../modules/run-tracking/src/RunTracking';
import {
  compareLatest, comparePeriod, groupByMonth, heartChange, inPeriod, paceChange, periodLabel, periodOptions,
  periodStats, previousLabel, previousPeriod, recordDate, recordShapeKey, recordShapePath, runPaceSeconds, shapePoints,
} from './run-records';

let seq = 0;
const run = (year: number, month: number, day: number, km: number, seconds: number, heart: number | null, patch: Partial<RunSummary> = {}): RunSummary => ({
  id: `run-${seq++}`, started: new Date(year, month - 1, day, 7, 12).getTime() / 1000, status: 'completed',
  duration: seconds, elapsed: seconds, distance: km * 1000, averagePace: seconds / km, averageHeartRate: heart,
  steps: 0, segments: 1, rawCount: 0, acceptedCount: 0, rejected: {}, backgroundCount: 0, foregroundCount: 0,
  maxSampleGap: 0, maxReceiptGap: 0, incomplete: false, errors: [], charging: false, watchEnabled: false, lowPower: false, metricVersion: 1,
  ...patch,
});

const records = [
  run(2026, 12, 5, 5.02, 1721, 152),
  run(2026, 12, 3, 3.10, 1078, null),
  run(2026, 11, 30, 7.20, 2465, 155),
  run(2026, 11, 27, 5.00, 1770, 158),
  run(2026, 11, 24, 4.12, 1446, 156),
  run(2026, 10, 29, 6.05, 2167, 159),
  run(2026, 10, 25, 10.02, 3659, 161),
  run(2026, 10, 21, 5.01, 1799, 160),
  run(2025, 12, 20, 5.00, 1950, 168),
];

test('the latest run is compared with the run right before it, and heart only when both have it', () => {
  const latest = compareLatest(records);
  expect(latest.latest?.started).toBe(records[0].started);
  expect(latest.pace).toBe(5); // 5′48″ → 5′43″
  expect(latest.heart).toBeNull(); // 12/3 has no heart
  const withHeart = compareLatest(records.slice(2));
  expect(withHeart.heart).toBe(3); // 158 → 155
  expect(compareLatest([records[0]])).toMatchObject({ pace: null, heart: null });
  expect(compareLatest([])).toMatchObject({ latest: null, pace: null, heart: null });
});

test('comparisons skip runs that are not finished, while the list keeps them', () => {
  const interrupted = run(2026, 12, 6, 1.00, 400, 170, { status: 'interrupted' });
  expect(compareLatest([interrupted, ...records]).latest?.started).toBe(records[0].started);
  expect(periodStats([interrupted]).count).toBe(0);
  expect(groupByMonth([interrupted, ...records], 2026)[0].runs[0]).toBe(interrupted);
});

test('a month is compared with the month before by time over distance and the mean of run hearts', () => {
  const november = comparePeriod(records, { kind: 'month', year: 2026, month: 11 });
  expect(november.stats.count).toBe(3);
  expect(Math.round(november.stats.pace!)).toBe(348); // 94:41 over 16.32 km
  expect(Math.round(november.stats.heart!)).toBe(156);
  expect(november.pace).toBe(14); // October 6′02″
  expect(november.heart).toBe(4);
  const october = comparePeriod(records, { kind: 'month', year: 2026, month: 10 });
  expect(october.previous).toBeNull();
  expect(october.pace).toBeNull();
});

test('years compare with the year before; January looks back to last December', () => {
  const year = comparePeriod(records, { kind: 'year', year: 2026 });
  expect(year.stats.count).toBe(8);
  expect(year.previous?.count).toBe(1);
  expect(year.pace).toBeGreaterThan(0);
  expect(previousPeriod({ kind: 'month', year: 2027, month: 1 })).toEqual({ kind: 'month', year: 2026, month: 12 });
  expect(previousPeriod({ kind: 'all' })).toBeNull();
  expect(previousLabel({ kind: 'month', year: 2026, month: 11 })).toBe('10월');
  expect(previousLabel({ kind: 'year', year: 2026 })).toBe('2025년');
});

test('heart is compared between periods only when both have heart readings', () => {
  const noHeart = [run(2026, 9, 1, 5, 1800, null), run(2026, 8, 1, 5, 1900, 160)];
  expect(comparePeriod(noHeart, { kind: 'month', year: 2026, month: 9 })).toMatchObject({ pace: 20, heart: null });
});

test('grouping, period filters and the sheet options follow local dates', () => {
  const groups = groupByMonth(records, 2026);
  expect(groups.map(group => group.title)).toEqual(['12월', '11월', '10월', '2025년 12월']);
  expect(records.filter(r => inPeriod(r, { kind: 'month', year: 2026, month: 12 }))).toHaveLength(2);
  const options = periodOptions(records);
  expect(options.map(option => [option.year, option.count])).toEqual([[2026, 8], [2025, 1]]);
  expect(options[0].months[10]).toBe(3);
  expect(periodLabel({ kind: 'all' })).toBe('전체');
  expect(periodLabel({ kind: 'month', year: 2026, month: 11 })).toBe('2026년 11월');
  expect(recordDate(records[0])).toBe('12월 5일 토');
});

test('pace falls back to time over distance, and change labels read naturally', () => {
  expect(runPaceSeconds(run(2026, 1, 1, 2, 600, null, { averagePace: null }))).toBe(300);
  expect(runPaceSeconds(run(2026, 1, 1, 0, 600, null, { averagePace: null, distance: 0 }))).toBeNull();
  expect(paceChange(5)).toEqual({ text: '5초 빨라짐', better: true });
  expect(paceChange(-72)).toEqual({ text: '1분 12초 느려짐', better: false });
  expect(paceChange(60)?.text).toBe('1분 빨라짐');
  expect(paceChange(null)).toBeNull();
  expect(heartChange(4)).toEqual({ text: '4 낮아짐', better: true });
  expect(heartChange(-2)).toEqual({ text: '2 높아짐', better: false });
  expect(heartChange(0)?.text).toBe('같음');
});

test('the small route shape fits inside the box, keeps north up and breaks between segments', () => {
  const p = (latitude: number, longitude: number, segment = 1) => ({ latitude, longitude, time: 1, segment });
  const path = recordShapePath([p(37.5, 127), p(37.51, 127), p(37.51, 127.01, 2), p(37.52, 127.01, 2)], 44, 9);
  expect(path.match(/M/g)).toHaveLength(2);
  const numbers = path.match(/-?\d+(\.\d+)?/g)!.map(Number);
  for (const n of numbers) { expect(n).toBeGreaterThanOrEqual(0); expect(n).toBeLessThanOrEqual(44); }
  expect(path.startsWith('M')).toBe(true);
  expect(numbers[1]).toBeGreaterThan(numbers[3]); // the first point is south, so lower on screen
  expect(recordShapePath([p(37.5, 127)])).toBe('');
});

test('a run without distance keeps its count but stays out of the period pace', () => {
  const moved = [run(2026, 12, 5, 0.44, 142, null), run(2026, 12, 5, 0.43, 111, null)];
  const still = run(2026, 12, 8, 0, 15, null, { averagePace: null as unknown as number });
  const withStill = periodStats([...moved, still]);
  expect(withStill.count).toBe(3);
  expect(withStill.distance).toBeCloseTo(870);
  expect(withStill.pace).toBeCloseTo(periodStats(moved).pace!);
  expect(periodStats([still]).pace).toBeNull();
});

test('the period sheet counts finished runs only', () => {
  const paused = run(2026, 9, 1, 1, 400, null, { status: 'interrupted' });
  const options = periodOptions([paused, ...records]);
  expect(options[0].months[8]).toBe(0);
  expect(options[0].count).toBe(8);
});

test('a resumed run gets a new thumbnail key, and native rows become route points', () => {
  const paused = run(2026, 12, 9, 0.8, 300, null, { status: 'interrupted' });
  expect(recordShapeKey({ ...paused, status: 'completed', distance: 5000 })).not.toBe(recordShapeKey(paused));
  expect(shapePoints([[37.5, 127, 1], [37.6]])).toEqual([{ latitude: 37.5, longitude: 127, segment: 1, time: 0 }]);
});
