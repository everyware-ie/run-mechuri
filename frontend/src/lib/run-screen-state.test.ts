import { act, createElement } from 'react';
import { create, type ReactTestRenderer } from 'react-test-renderer';
import { AppState, Text, type AppStateStatus } from 'react-native';
import RunScreen from '../app/(home)/internal-run';
import { RunSheet } from '@/components/run-measurement';
import { ThemedButton } from '@/components/ui';
import { RunAction } from '@/components/run-tracking-ui';
import { Tracking } from '../../modules/run-tracking/src/RunTracking';

// Cold RN screen initialization can exceed the default 5s on a shared runner.
// The polling assertions still use fake time, rather than real delays.
jest.setTimeout(15_000);

// Jest hoists module factories before imports.
// eslint-disable-next-line @typescript-eslint/no-require-imports
jest.mock('@react-native-async-storage/async-storage', () => jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('expo-router', () => ({ useIsFocused: () => true, useFocusEffect: (callback: () => unknown) => require('react').useEffect(callback, [callback]), router: { push: jest.fn() } }));
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-symbols', () => ({ SymbolView: () => null }));
jest.mock('@/components/run-map', () => ({ RunMap: () => null }));
jest.mock('@/components/screen-header', () => ({ ScreenHeader: () => null }));
jest.mock('@/components/run-tracking-ui', () => ({ RunDisclosure: () => null, RunMetric: () => null, RunStatus: () => null, RunAction: () => null, runUI: {} }));
jest.mock('../../modules/run-tracking/src/RunTracking', () => ({ trackingEnabled: true, Tracking: { state: jest.fn(), records: jest.fn(), startWithHeartSource: jest.fn(), prepare: jest.fn(), cancelPreparation: jest.fn() } }));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const state = Tracking!.state as jest.Mock;
const snapshot = { summary: null, phase: 'idle', locationPermission: 0, preciseLocation: false };
let renderer: ReactTestRenderer;
let listener: (status: AppStateStatus) => void;
const text = () => renderer.root.findAllByType(Text).map(node => node.props.children).flat().join(' ');
const labelled = (label: string) => renderer.root.findAll(node => node.props.accessibilityLabel === label).length > 0;
beforeEach(() => {
  jest.clearAllMocks(); jest.useFakeTimers();
  delete Tracking!.finishRun;
  Object.defineProperty(AppState, 'currentState', { configurable: true, writable: true, value: 'active' });
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, callback) => { listener = callback; return { remove: jest.fn() }; });
  (Tracking!.records as jest.Mock).mockResolvedValue({ records: [], damaged: [] });
  (Tracking!.cancelPreparation as jest.Mock).mockResolvedValue(undefined);
});
afterEach(async () => { await act(async () => renderer?.unmount()); jest.restoreAllMocks(); jest.useRealTimers(); });
test('a recovered poll removes the read error without requiring a new action', async () => {
  state.mockRejectedValueOnce(new Error('temporary')).mockResolvedValue(snapshot);
  await act(async () => { renderer = create(createElement(RunScreen)); });
  expect(text()).toContain('러닝 상태를 확인하지 못했어요.');
  await act(async () => { jest.advanceTimersByTime(1000); });
  expect(text()).not.toContain('러닝 상태를 확인하지 못했어요.');
});
test('a read started before backgrounding cannot start GPS or publish its delayed reply', async () => {
  let resolve!: (value: unknown) => void;
  state.mockReturnValueOnce(new Promise(yes => { resolve = yes; })).mockResolvedValue(snapshot);
  await act(async () => { renderer = create(createElement(RunScreen)); });
  await act(async () => { AppState.currentState = 'background'; listener('background'); });
  await act(async () => { resolve({ ...snapshot, locationPermission: 4, preciseLocation: true }); });
  expect(Tracking!.prepare).not.toHaveBeenCalled();
  await act(async () => { jest.advanceTimersByTime(5000); });
  expect(state).toHaveBeenCalledTimes(1);
  await act(async () => { AppState.currentState = 'active'; listener('active'); });
  expect(state).toHaveBeenCalledTimes(2);
  expect(text()).not.toContain('러닝 상태를 확인하지 못했어요.');
});

test('new runs only read HealthKit and expose no heart source options', async () => {
  const ready = { ...snapshot, phase: 'ready' };
  state.mockResolvedValue(ready);
  (Tracking!.startWithHeartSource as jest.Mock).mockResolvedValue(ready);
  await act(async () => { renderer = create(createElement(RunScreen)); });
  expect(renderer.root.findAll(node => node.props.accessibilityRole === 'radio')).toHaveLength(0);
  expect(text()).not.toContain('Runary 워치 직접 측정');
  expect(labelled('워치, 꺼짐')).toBe(true);
  const start = renderer.root.findAllByType(RunAction).find(node => node.props.title === '러닝 시작')!;
  await act(async () => { start.props.onPress(); });
  expect(Tracking!.startWithHeartSource).toHaveBeenCalledWith('health');
});

test('GPS reads as a problem only after location was refused, not before it was asked', async () => {
  state.mockResolvedValue(snapshot);
  await act(async () => { renderer = create(createElement(RunScreen)); });
  expect(labelled('GPS, 시작하면 연결')).toBe(true);
  await act(async () => renderer.unmount());
  state.mockResolvedValue({ ...snapshot, locationPermission: 2 });
  await act(async () => { renderer = create(createElement(RunScreen)); });
  expect(labelled('GPS, 권한 필요')).toBe(true);
});

test('finishing a run started from the records brings the run tab back to the measure tab', async () => {
  state.mockResolvedValue(snapshot);
  await act(async () => { renderer = create(createElement(RunScreen)); });
  const tabs = () => renderer.root.findAll(node => node.props.accessibilityRole === 'tab' && typeof node.props.onPress === 'function' && typeof node.type !== 'string');
  await act(async () => { tabs()[1].props.onPress(); });
  expect(tabs()[1].props.accessibilityState).toEqual({ selected: true });
  state.mockResolvedValue({ ...snapshot, summary: { id: 'run', status: 'running', heartSource: 'health', watchEnabled: false, duration: 0, distance: 0 } });
  await act(async () => { jest.advanceTimersByTime(1000); });
  expect(tabs()).toHaveLength(0);
  state.mockResolvedValue(snapshot);
  await act(async () => { jest.advanceTimersByTime(1000); });
  expect(tabs()[0].props.accessibilityState).toEqual({ selected: true });
});

test('HealthKit runs show Watch installation needs without requiring manual reconnect or direct collection', async () => {
  state.mockResolvedValue({ ...snapshot, summary: { id: 'test', status: 'running', heartSource: 'health', watchEnabled: false, duration: 0, distance: 0 }, watchState: 'notInstalled' });
  await act(async () => { renderer = create(createElement(RunScreen)); });
  expect(text()).toContain('워치 앱 설치·업데이트 필요');
  expect(text()).not.toContain('워치 다시 연결');
  expect(text()).not.toContain('워치에서 측정 시작을 확인');
});

test('a pending Watch start does not restart native GPS preparation from the screen poll', async () => {
  state.mockResolvedValue({ ...snapshot, phase: 'preparing', watchStartPending: true, locationPermission: 4, preciseLocation: true });
  await act(async () => { renderer = create(createElement(RunScreen)); });
  expect(Tracking!.prepare).not.toHaveBeenCalled();
  expect(text()).toContain('워치에서 요청한 러닝의 시작을 확인하고 있어요.');
});

test('an imported but delayed heart displays its average and measured time while waiting for fresh data', async () => {
  state.mockResolvedValue({ ...snapshot, summary: { id: 'test', status: 'running', heartSource: 'health', duration: 0, distance: 0,
    heartRate: null, averageHeartRate: 66, lastHeart: new Date(2026, 9, 7, 22, 58).getTime() / 1000 }, healthHeartState: 'reading' });
  await act(async () => { renderer = create(createElement(RunScreen)); });
  expect(text()).toContain('건강 앱에서 불러온 평균 심박 66 bpm · 마지막 측정 22:58');
  expect(text()).toContain('최신 심박을 기다리고 있어요.');
  expect(text()).not.toContain('건강 앱에 새 심박이 저장되기를 기다려요.');
});


test('finish sheet cancellation preserves the run and duplicate confirmation finishes once', async () => {
  state.mockResolvedValue({ ...snapshot, summary: { id: 'same-run', status: 'running', duration: 60, distance: 100 } });
  Tracking!.finish = jest.fn().mockResolvedValue(undefined);
  await act(async () => { renderer = create(createElement(RunScreen)); });
  const stop = () => renderer.root.findAllByType(RunAction).find(node => node.props.title === '종료')!;
  await act(async () => { stop().props.onPress(); });
  const sheet = () => renderer.root.findAllByType(RunSheet).find(node => node.props.title === '러닝을 종료할까요?')!;
  expect(sheet().props.visible).toBe(true);
  await act(async () => { sheet().props.onClose(); });
  expect(Tracking!.finish).not.toHaveBeenCalled();
  expect(sheet().props.visible).toBe(false);
  await act(async () => { stop().props.onPress(); });
  const confirm = renderer.root.findAllByType(ThemedButton).find(node => node.props.title === '종료')!;
  await act(async () => { confirm.props.onPress(); confirm.props.onPress(); });
  expect(Tracking!.finish).toHaveBeenCalledTimes(1);
});

test('a finish sheet for a run cannot reappear or finish a replacement run', async () => {
  const run = (id: string) => ({ ...snapshot, summary: { id, status: 'running', duration: 60, distance: 100 } });
  state.mockResolvedValue(run('first'));
  Tracking!.finish = jest.fn().mockResolvedValue(undefined);
  await act(async () => { renderer = create(createElement(RunScreen)); });
  await act(async () => { renderer.root.findAllByType(RunAction).find(node => node.props.title === '종료')!.props.onPress(); });
  const oldConfirm = renderer.root.findAllByType(ThemedButton).find(node => node.props.title === '종료')!.props.onPress;
  state.mockResolvedValue(run('replacement'));
  await act(async () => { jest.advanceTimersByTime(1000); });
  expect(renderer.root.findAllByType(RunSheet).find(node => node.props.title === '러닝을 종료할까요?')!.props.visible).toBe(false);
  await act(async () => { oldConfirm(); });
  expect(Tracking!.finish).not.toHaveBeenCalled();
});

test('confirmation rechecks native identity before the next screen poll and sends a bound finish command', async () => {
  const run = (id: string) => ({ ...snapshot, summary: { id, status: 'running', duration: 60, distance: 100 } });
  state.mockResolvedValue(run('first'));
  Tracking!.finishRun = jest.fn().mockResolvedValue(undefined);
  Tracking!.finish = jest.fn().mockResolvedValue(undefined);
  await act(async () => { renderer = create(createElement(RunScreen)); });
  const open = async () => act(async () => { renderer.root.findAllByType(RunAction).find(node => node.props.title === '종료')!.props.onPress(); });
  const confirm = () => renderer.root.findAllByType(ThemedButton).find(node => node.props.title === '종료')!.props.onPress();
  await open();
  state.mockResolvedValue(run('replacement'));
  await act(async () => { confirm(); });
  expect(Tracking!.finishRun).not.toHaveBeenCalled();
  await open();
  await act(async () => { confirm(); confirm(); });
  expect(Tracking!.finishRun).toHaveBeenCalledTimes(1);
  expect(Tracking!.finishRun).toHaveBeenCalledWith('replacement');
  expect(Tracking!.finish).not.toHaveBeenCalled();
});
