import { achievedRunWeeks, dayKey, formatClock, formatDuration, formatKm, groupRunsByDay, sundayOf, monthCells, monthStats, recentWeeks } from './diary';

const at = (y: number, m: number, d: number, h = 7) => new Date(y, m - 1, d, h).getTime() / 1000;
let seq = 0;
const run = (started: number, distance: number, status: 'completed' | 'saving' = 'completed') => ({ id: `run-${++seq}`, started, distance, duration: distance / 3, status });

test('only completed runs count and two runs on one day become one day', () => {
  const days = groupRunsByDay([run(at(2026, 11, 10), 5000), run(at(2026, 11, 10, 20), 3000), run(at(2026, 11, 9), 4000, 'saving')]);
  expect(days.size).toBe(1);
  const day = days.get('2026-11-10')!;
  expect(day).toMatchObject({ count: 2, distance: 8000, longest: 5000 });
  expect(day.runs.map(r => r.distance)).toEqual([5000, 3000]);
  expect(day.runs[0].started).toBeLessThan(day.runs[1].started);
});

test('a run past midnight counts on the day it started', () => {
  expect(groupRunsByDay([run(at(2026, 11, 10, 23.9), 5000)]).has('2026-11-10')).toBe(true);
});

test('calendar starts on Sunday: Nov 2026 begins on a Sunday so there are no blanks', () => {
  const cells = monthCells(2026, 10);
  expect(cells[0]).toEqual({ day: 1, key: '2026-11-01' });
  expect(cells.filter(Boolean)).toHaveLength(30);
});

test('blanks fill the days before the first day and February handles 28 and 29 days', () => {
  // 2026-06-01 is a Monday, so one blank (Sunday) comes first.
  const june = monthCells(2026, 5);
  expect(june[0]).toBeNull();
  expect(june[1]).toEqual({ day: 1, key: '2026-06-01' });
  expect(monthCells(2026, 1).filter(Boolean)).toHaveLength(28);
  expect(monthCells(2028, 1).filter(Boolean)).toHaveLength(29);
});

test('month stats use only that month and the longest is a single run', () => {
  const runs = groupRunsByDay([run(at(2026, 11, 1), 5200), run(at(2026, 11, 6), 10000), run(at(2026, 11, 6, 20), 2000), run(at(2026, 10, 31), 9000)]);
  expect(monthStats(runs, 2026, 10)).toEqual({ days: 2, distance: 17200, longest: 10000 });
  expect(monthStats(runs, 2026, 11)).toEqual({ days: 0, distance: 0, longest: 0 });
});

test('weeks start on Sunday and mark run, today, future and rest', () => {
  expect(dayKey(sundayOf(new Date(2026, 10, 14)))).toBe('2026-11-08');
  const now = new Date(2026, 10, 11, 12);
  const runs = groupRunsByDay([run(at(2026, 11, 10), 5800), run(at(2026, 11, 8), 4500), run(at(2026, 11, 7), 3000)]);
  const weeks = recentWeeks(runs, now);
  expect(weeks.map(w => w.label)).toEqual(['이번 주', '지난주', '2주 전', '3주 전']);
  expect(weeks[0].days.map(d => d.state)).toEqual(['run', 'rest', 'run', 'today', 'future', 'future', 'future']);
  expect(weeks[0].distance).toBe(10300);
  expect(weeks[1].days[6].state).toBe('run');
  expect(weeks[1].distance).toBe(3000);
});

test('a weekly achievement counts each completed day once across a month boundary', () => {
  const now = new Date(2026, 11, 6, 12);
  const records = [
    run(at(2026, 12, 5), 3000),
    run(at(2026, 12, 1), 5000),
    run(at(2026, 11, 29), 4000),
    run(at(2026, 12, 1, 20), 3000),
    run(at(2026, 12, 2), 3000, 'saving'),
    run(at(2026, 11, 28), 3000),
  ];
  const firstThree = groupRunsByDay(records);
  expect(achievedRunWeeks(firstThree, now).size).toBe(0);

  const fourDays = groupRunsByDay([...records, run(at(2026, 12, 3), 3500)]);
  expect([...achievedRunWeeks(fourDays, now)]).toEqual([
    ['2026-11-29', ['2026-11-29', '2026-12-01', '2026-12-03', '2026-12-05']],
  ]);
  fourDays.delete('2026-12-01');
  expect(achievedRunWeeks(fourDays, now).size).toBe(0);
});

test('a stored record dated after today does not complete this week early', () => {
  const records = [6, 7, 8, 9].map(day => run(at(2026, 12, day), 4000));
  expect(achievedRunWeeks(groupRunsByDay(records), new Date(2026, 11, 8, 12)).size).toBe(0);
});

test('distance is shown in km with one decimal', () => {
  expect(formatKm(35000)).toBe('35.0km');
  expect(formatKm(0)).toBe('0.0km');
  expect(formatKm(5840)).toBe('5.8km');
});

test('clock and duration are formatted for the day sheet', () => {
  expect(formatClock(at(2026, 11, 10, 7))).toBe('07:00');
  expect(formatClock(at(2026, 11, 10, 20))).toBe('20:00');
  expect(formatDuration(0)).toBe('0분');
  expect(formatDuration(1920)).toBe('32분');
  expect(formatDuration(3900)).toBe('1시간 5분');
});
