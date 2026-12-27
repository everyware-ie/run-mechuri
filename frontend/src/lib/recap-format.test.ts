import { buildRecap } from './recap';
import { formatClock, formatHms, formatDuration, formatKm, formatPace, metaphorLine, monthDay, RECAP_STORE_URL, runnerChips, runnerTitle, shareText, streakLine } from './recap-format';
import { SAMPLE_RECAP, SAMPLE_RUNS } from './recap-sample';

test('km: whole numbers from 100 km, otherwise one decimal without a trailing .0', () => {
  expect(formatKm(614000)).toBe('614');
  expect(formatKm(613600)).toBe('614');
  expect(formatKm(15200)).toBe('15.2');
  expect(formatKm(82000)).toBe('82');
  expect(formatKm(5049)).toBe('5');
});

test('duration and pace', () => {
  expect(formatDuration(232080)).toBe('64시간 28분');
  expect(formatDuration(1680)).toBe('28분');
  expect(formatPace(378)).toBe('6′18″/km');
  expect(formatPace(359.6)).toBe('6′00″/km');
});

test('month and day from a date key or ISO time', () => {
  expect(monthDay('2026-03-02')).toBe('3월 2일');
  expect(monthDay(new Date(2026, 9, 18, 6).toISOString())).toBe('10월 18일');
});

test('§2 streak line: weeks in a row, or the dates when it is only one week', () => {
  expect(streakLine({ weeks: 8, startDate: '2026-03-02' })).toBe('3월 2일부터 8주 연속 뛰었어요.');
  expect(streakLine({ weeks: 1, startDate: '2026-04-07' })).toBe('4월 7일에 뛰었어요.');
});

test('§5 metaphor line', () => {
  expect(metaphorLine(614000, SAMPLE_RECAP.distanceMetaphor)).toEqual({ text: '614 km, 마라톤 풀코스를 14번 넘게 달린 거리예요.', big: '×14' });
  expect(metaphorLine(30000, { unit: 'half', unitMeters: 21097.5, times: 1, ratio: 1.42 }).text).toBe('30 km, 하프 마라톤을 1번 넘게 달린 거리예요.');
  expect(metaphorLine(12000, { unit: '5k', unitMeters: 5000, times: 2, ratio: 2.4 }).text).toBe('12 km, 5 km를 2번 넘게 달린 거리예요.');
  // ponytail: 5 km보다 짧으면 FRD에 규칙이 없어 배수로 쓴다
  expect(metaphorLine(3000, { unit: '5k', unitMeters: 5000, times: 0, ratio: 0.6 })).toEqual({ text: '3 km, 5 km의 0.6배를 달린 거리예요.', big: '×0.6' });
});

test('§6 runner title and reason chips', () => {
  expect(runnerTitle(SAMPLE_RECAP.runnerType)).toBe('꾸준한 새벽 러너');
  expect(runnerTitle({ modifier: '나만의 속도로 달리는', period: null })).toBe('나만의 속도로 달리는 러너');
  expect(runnerChips(SAMPLE_RECAP)).toEqual(['8주 연속', '새벽 6시대']);
});

test('§6 chips follow the modifier that was picked', () => {
  const at = (m: number, d: number, km: number) => ({ id: `${m}-${d}-${km}`, date: new Date(2026, m - 1, d, 19).toISOString(), distanceMeters: km * 1000, durationSeconds: km * 360, isIndoor: false });
  const far = buildRecap([at(1, 4, 5), at(3, 4, 21.3), at(6, 4, 5)], 2026, new Date(2026, 11, 26))!;
  expect(runnerChips(far)).toEqual(['한 번에 21.3 km', '저녁 19시대']);
  const few = buildRecap([at(1, 4, 5)], 2026, new Date(2026, 11, 26))!;
  expect(runnerChips(few)).toEqual([]);
});

test('N1 time is h:mm:ss', () => {
  expect(formatHms(5746)).toBe('1:35:46');
  expect(formatHms(1950)).toBe('0:32:30');
});

test('story time is h:mm', () => {
  expect(formatClock(232080)).toBe('64:28');
  expect(formatClock(1980)).toBe('0:33');
});

describe('share text (PRD: one text for every card, 2026-12-27)', () => {
  test('total and the longest day, then the campaign link', () => {
    expect(shareText(SAMPLE_RECAP, SAMPLE_RUNS)).toBe(`2026년 614 km. 제일 멀리 달린 날은 10월 18일 15.2 km 🏃\n내 리캡 만들기 ${RECAP_STORE_URL}`);
  });

  test('without a longest run it uses the total distance, or days when there is no distance', () => {
    const only = { ...SAMPLE_RECAP, featured: { firstId: 'sample-first', longestId: null } };
    expect(shareText(only, SAMPLE_RUNS).split('\n')[0]).toBe('2026년 614 km를 달렸어요 🏃');
    const noDistance = { ...only, totals: { ...only.totals, distanceMeters: 0, days: 41 } };
    expect(shareText(noDistance, SAMPLE_RUNS).split('\n')[0]).toBe('2026년에 41일을 달렸어요 🏃');
  });

  test('the link carries the campaign token', () => {
    expect(RECAP_STORE_URL).toContain('ct=');
  });
});
