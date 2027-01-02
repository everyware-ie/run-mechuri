import { act, createElement } from 'react';
import { create, type ReactTestRenderer } from 'react-test-renderer';
import { Text } from 'react-native';
import { Path } from 'react-native-svg';
import { Tracking, type RunSummary } from '../../modules/run-tracking/src/RunTracking';
import { RecordPeriodSheet, RunConnectionCard, RunRecordsList } from './run-records';

jest.mock('expo-router', () => ({ useIsFocused: () => true }));
jest.mock('expo-symbols', () => ({ SymbolView: () => null }));
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('../../modules/run-tracking/src/RunTracking', () => ({ trackingEnabled: true, Tracking: { detail: jest.fn(), routeShape: jest.fn().mockResolvedValue([]) } }));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let seq = 0;
const run = (month: number, day: number, km: number, seconds: number, heart: number | null, patch: Partial<RunSummary> = {}): RunSummary => ({
  id: `r${seq++}`, started: new Date(2026, month - 1, day, 7).getTime() / 1000, status: 'completed', duration: seconds, elapsed: seconds,
  distance: km * 1000, averagePace: seconds / km, averageHeartRate: heart, steps: 0, segments: 1, rawCount: 0, acceptedCount: 0, rejected: {},
  backgroundCount: 0, foregroundCount: 0, maxSampleGap: 0, maxReceiptGap: 0, incomplete: false, errors: [], charging: false, watchEnabled: false, lowPower: false, metricVersion: 1,
  ...patch,
});
const records = [run(12, 5, 5.02, 1721, 152), run(12, 3, 3.1, 1078, 155), run(11, 30, 7.2, 2465, 155), run(10, 29, 6.05, 2167, 159)];

let renderer: ReactTestRenderer;
// Pressable 는 테스트에서 forwardRef로 감싸져 타입으로 찾기 어렵다. 누를 수 있는 노드를 속성으로 찾는다.
const pressables = () => renderer.root.findAll(node => typeof node.props.onPress === 'function' && node.props.accessibilityRole === 'button' && typeof node.type !== 'string');
const text = () => renderer.root.findAllByType(Text).map(node => node.props.children).flat(3).filter(value => typeof value === 'string').join(' ');
const section = (props: Partial<Parameters<typeof RunRecordsList>[0]> = {}) => createElement(RunRecordsList, {
  records, damaged: [], period: { kind: 'all' }, now: new Date(2026, 11, 10, 9), busy: false, onOpen: jest.fn(), onRecover: jest.fn(),
  onPeriod: jest.fn(), onClearPeriod: jest.fn(), damagedNotice: () => null, ...props,
});
const sheet = (props: Partial<Parameters<typeof RecordPeriodSheet>[0]> = {}) => createElement(RecordPeriodSheet, {
  visible: true, records, period: { kind: 'all' }, onSelect: jest.fn(), onClose: jest.fn(), ...props,
});
const labelled = (start: string) => pressables().filter(node => String(node.props.accessibilityLabel).startsWith(start));
const chosen = () => pressables().filter(node => node.props.accessibilityState?.selected).map(node => node.props.accessibilityLabel);
afterEach(async () => { await act(async () => renderer?.unmount()); });

test('all records show the latest run against the one before, grouped by week and then by month', async () => {
  await act(async () => { renderer = create(section()); });
  expect(text()).toContain('최근 러닝');
  expect(text()).toContain('직전 기록과 비교');
  expect(text()).toContain('5초 빨라짐');
  expect(text()).toContain('3 낮아짐');
  for (const title of ['지난주', '10월']) expect(text()).toContain(title);
  expect(text()).toContain('3번 · 15.32km');
  expect(text()).toContain('여기가 첫 기록이에요');
});

test('a chosen month compares with the month before and offers a way back to all', async () => {
  const onClearPeriod = jest.fn();
  await act(async () => { renderer = create(section({ period: { kind: 'month', year: 2026, month: 11 }, onClearPeriod })); });
  expect(text()).toContain('2026년 11월');
  expect(text()).toContain('10월과 비교');
  expect(text()).not.toContain('12월 5일');
  const clear = pressables().find(node => node.findAllByType(Text).some(t => t.props.children === '전체 보기'))!;
  await act(async () => { clear.props.onPress(); });
  expect(onClearPeriod).toHaveBeenCalled();
});

test('the period button opens the sheet, and an empty list has no period to pick', async () => {
  const onPeriod = jest.fn();
  await act(async () => { renderer = create(section({ onPeriod })); });
  await act(async () => { labelled('기간 고르기, 지금 전체 기록')[0].props.onPress(); });
  expect(onPeriod).toHaveBeenCalled();
  await act(async () => { renderer.update(section({ records: [] })); });
  expect(labelled('기간 고르기')).toHaveLength(0);
  expect(text()).toContain('첫 러닝을 마치면 여기에 남아요.');
  expect(text()).not.toContain('여기가 첫 기록이에요');
});

test('unfinished runs keep the way back into the run', async () => {
  const onRecover = jest.fn();
  const paused = run(12, 6, 1, 400, null, { status: 'interrupted' });
  await act(async () => { renderer = create(section({ records: [paused, ...records], onRecover })); });
  const back = pressables().find(node => node.findAllByType(Text).some(t => t.props.children === '중단된 러닝으로 돌아가기'))!;
  await act(async () => { back.props.onPress(); });
  expect(onRecover).toHaveBeenCalledWith(paused.id);
});

test('the period sheet marks only the period being shown, and only months with runs can be chosen', async () => {
  const onSelect = jest.fn();
  await act(async () => { renderer = create(sheet({ onSelect })); });
  expect(chosen()).toEqual(['전체 기록']);
  const months = labelled('2026년 ');
  expect(months).toHaveLength(12);
  expect(months[0].props.disabled).toBe(true);
  expect(months[10].props.disabled).toBe(false);
  // 이미 보고 있는 것을 누르면 아무 일도 없다
  await act(async () => { labelled('전체 기록')[0].props.onPress(); });
  expect(onSelect).not.toHaveBeenCalled();
  await act(async () => { months[10].props.onPress(); });
  expect(onSelect).toHaveBeenCalledWith({ kind: 'month', year: 2026, month: 11 });
  await act(async () => renderer.unmount());
  await act(async () => { renderer = create(sheet({ period: { kind: 'month', year: 2026, month: 11 } })); });
  expect(chosen()).toEqual(['2026년 11월, 1번']);
});

test('the year tab lists years with totals, and opens first when a year is shown', async () => {
  const onSelect = jest.fn();
  await act(async () => { renderer = create(sheet({ onSelect })); });
  const yearTab = () => renderer.root.findAll(node => node.props.accessibilityRole === 'tab' && typeof node.props.onPress === 'function')[1];
  await act(async () => { yearTab().props.onPress(); });
  const year = labelled('2026년, 4번 · 21.37km')[0];
  await act(async () => { year.props.onPress(); });
  expect(onSelect).toHaveBeenCalledWith({ kind: 'year', year: 2026 });
  await act(async () => renderer.unmount());
  await act(async () => { renderer = create(sheet({ period: { kind: 'year', year: 2026 } })); });
  expect(chosen()).toEqual(['2026년, 4번 · 21.37km']);
});

test('the period sheet counts only finished runs, like the summary', async () => {
  const paused = run(11, 2, 1, 400, null, { status: 'interrupted' });
  await act(async () => { renderer = create(sheet({ records: [paused, ...records] })); });
  expect(labelled('2026년 11월')[0].props.accessibilityLabel).toBe('2026년 11월, 1번');
});

test('thumbnails come from the off-main-thread route shape, not the full detail', async () => {
  const routeShape = Tracking!.routeShape as jest.Mock;
  routeShape.mockResolvedValueOnce([[37.5663, 126.9779, 0], [37.5672, 126.9781, 0], [37.5675, 126.9795, 0]]);
  await act(async () => { renderer = create(section({ records: [run(12, 20, 1, 300, null)] })); });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
  expect(routeShape).toHaveBeenCalledWith(expect.any(String), 120);
  expect(Tracking!.detail).not.toHaveBeenCalled();
  expect(renderer.root.findAllByType(Path)[0]?.props.d).toMatch(/^M/);
});

test('the connection card reads each status out loud', async () => {
  await act(async () => { renderer = create(createElement(RunConnectionCard, { items: [{ title: 'GPS', status: '준비됨', tone: 'ready', symbol: 'location.fill', onPress: jest.fn() }] })); });
  expect(pressables()[0].props.accessibilityLabel).toBe('GPS, 준비됨');
});
