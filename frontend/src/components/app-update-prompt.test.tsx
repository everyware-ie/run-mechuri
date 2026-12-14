import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, createElement } from 'react';
import { create, type ReactTestRenderer } from 'react-test-renderer';
import { AccessibilityInfo, AppState, Linking, Text } from 'react-native';
import { Tracking } from '../../modules/run-tracking/src/RunTracking';
import { holdUpdatePrompt } from '@/state/update-prompt-hold';
import { AppUpdatePrompt } from './app-update-prompt';

jest.mock('@react-native-async-storage/async-storage', () => jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('expo-symbols', () => ({ SymbolView: () => null }));
jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { version: '1.0.2' } } }));
jest.mock('../../modules/run-tracking/src/RunTracking', () => ({ trackingEnabled: true, Tracking: { appVersion: '1.0.2', state: jest.fn() } }));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const state = Tracking!.state as jest.Mock;
const storeUrl = 'https://apps.apple.com/kr/app/runary/id1';
const answer = (version: string) => ({ ok: true, json: async () => ({ results: [{ version, trackViewUrl: storeUrl, minimumOsVersion: '1.0' }] }) });
let renderer: ReactTestRenderer;
const text = () => renderer.root.findAllByType(Text).map(node => node.props.children).flat().join(' ');
const button = (label: string) => renderer.root.findAll(node => node.props.accessibilityRole === 'button' && typeof node.props.onPress === 'function' && typeof node.type !== 'string'
  && node.findAllByType(Text).some(t => t.props.children === label))[0];
const mount = async () => {
  await act(async () => { renderer = create(createElement(AppUpdatePrompt, { enabled: true })); });
  await act(async () => { jest.advanceTimersByTime(1500); });
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
};

beforeEach(async () => {
  jest.useFakeTimers();
  Object.defineProperty(AppState, 'currentState', { configurable: true, writable: true, value: 'active' });
  await AsyncStorage.clear();
  state.mockReset().mockResolvedValue({ summary: null });
  jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation(() => {});
});
afterEach(async () => { await act(async () => renderer?.unmount()); jest.useRealTimers(); jest.restoreAllMocks(); });

test('a new last number offers the update and later hides it for three days', async () => {
  global.fetch = jest.fn().mockResolvedValue(answer('1.0.3')) as unknown as typeof fetch;
  await mount();
  expect(text()).toContain('새 버전이 나왔어요');
  expect(text()).toContain('App Store에서 새 버전을 받을 수 있어요.');
  await act(async () => { button('나중에').props.onPress(); });
  expect(text()).not.toContain('새 버전이 나왔어요');
  expect(Number(await AsyncStorage.getItem('appUpdate.laterAt'))).toBeGreaterThan(0);
});

test('a new middle number blocks the app with one update button that keeps the prompt open', async () => {
  global.fetch = jest.fn().mockResolvedValue(answer('1.1.0')) as unknown as typeof fetch;
  await mount();
  expect(text()).toContain('업데이트가 필요해요');
  expect(text()).toContain('기록과 결과물은 그대로 남아요.');
  expect(button('나중에')).toBeUndefined();
  await act(async () => { button('업데이트').props.onPress(); });
  expect(Linking.openURL).toHaveBeenCalledWith(storeUrl);
  expect(text()).toContain('업데이트가 필요해요');
});

test('a run in progress waits until the run is finished and saved', async () => {
  global.fetch = jest.fn().mockResolvedValue(answer('1.1.0')) as unknown as typeof fetch;
  state.mockResolvedValue({ summary: { id: 'run', status: 'running', started: Date.now() / 1000 } });
  await mount();
  expect(text()).not.toContain('업데이트가 필요해요');
  state.mockResolvedValue({ summary: null });
  await act(async () => { jest.advanceTimersByTime(5000); });
  await act(async () => { await Promise.resolve(); });
  expect(text()).toContain('업데이트가 필요해요');
});

test('making a video holds the prompt until it is done', async () => {
  global.fetch = jest.fn().mockResolvedValue(answer('1.0.3')) as unknown as typeof fetch;
  let release!: () => void;
  act(() => { release = holdUpdatePrompt(); });
  await mount();
  expect(text()).not.toContain('새 버전이 나왔어요');
  await act(async () => { release(); release(); });
  expect(text()).toContain('새 버전이 나왔어요');
});

test('nothing shows when the store is not newer or cannot be reached', async () => {
  global.fetch = jest.fn().mockResolvedValue(answer('1.0.2')) as unknown as typeof fetch;
  await mount();
  expect(text()).toBe('');
  await act(async () => renderer.unmount());
  global.fetch = jest.fn().mockRejectedValue(new TypeError('Network request failed')) as unknown as typeof fetch;
  await mount();
  expect(text()).toBe('');
});

const comeBack = async () => {
  await act(async () => { (AppState.addEventListener as unknown as jest.Mock).mock.calls.forEach(([, listener]) => listener('active')); });
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
};

test('VoiceOver starts at the title when the prompt appears', async () => {
  global.fetch = jest.fn().mockResolvedValue(answer('1.1.0')) as unknown as typeof fetch;
  await mount();
  const title = renderer.root.findAll(node => node.props.accessibilityRole === 'header')[0];
  expect(AccessibilityInfo.sendAccessibilityEvent).toHaveBeenCalledWith(expect.anything(), 'focus');
  expect(title.props.children).toBe('업데이트가 필요해요');
});

test('later pressed while a check is on its way keeps the prompt closed', async () => {
  jest.spyOn(AppState, 'addEventListener');
  global.fetch = jest.fn().mockResolvedValue(answer('1.0.3')) as unknown as typeof fetch;
  await mount();
  let respond!: (value: unknown) => void;
  global.fetch = jest.fn(() => new Promise(resolve => { respond = resolve; })) as unknown as typeof fetch;
  await act(async () => { (AppState.addEventListener as unknown as jest.Mock).mock.calls.forEach(([, listener]) => listener('active')); });
  await act(async () => { button('나중에').props.onPress(); });
  await act(async () => { respond(answer('1.0.3')); await Promise.resolve(); await Promise.resolve(); });
  expect(text()).not.toContain('새 버전이 나왔어요');
});

test('an older answer right after release does not lift the required prompt', async () => {
  jest.spyOn(AppState, 'addEventListener');
  global.fetch = jest.fn().mockResolvedValue(answer('1.1.0')) as unknown as typeof fetch;
  await mount();
  expect(text()).toContain('업데이트가 필요해요');
  global.fetch = jest.fn().mockResolvedValue(answer('1.0.2')) as unknown as typeof fetch;
  await comeBack();
  expect(text()).toContain('업데이트가 필요해요');
});

test('a run left behind does not hold the required prompt, a recent pause does', async () => {
  global.fetch = jest.fn().mockResolvedValue(answer('1.1.0')) as unknown as typeof fetch;
  state.mockResolvedValue({ summary: { id: 'old', status: 'interrupted', started: Date.now() / 1000 - 60 } });
  await mount();
  expect(text()).toContain('업데이트가 필요해요');
  await act(async () => renderer.unmount());
  state.mockResolvedValue({ summary: { id: 'now', status: 'paused', started: Date.now() / 1000 - 600 } });
  await mount();
  expect(text()).not.toContain('업데이트가 필요해요');
});
