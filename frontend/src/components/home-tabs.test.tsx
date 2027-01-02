import { act, createElement } from 'react';
import { create, type ReactTestRenderer } from 'react-test-renderer';
import { AppState, type AppStateStatus } from 'react-native';
import { HomeTabs } from './home-tabs';
import { Tracking } from '../../modules/run-tracking/src/RunTracking';
import type { HomeRunStatus } from '@/state/home-tabs';
import { tellBoardChange } from '@/lib/board-changes';

let mockPathname = '/';
let mockEnabled = true;
let mockReport: (status: HomeRunStatus) => void;
let mockSelect: (selecting: boolean) => void;
let mockReady = true;
let mockCheers = false;
const mockGate = jest.fn((_active: boolean) => mockReady);
jest.mock('@/hooks/use-home-gate', () => ({ useHomeGate: (active: boolean) => mockGate(active) }));
jest.mock('@/state/my-boards', () => ({ MyBoardsProvider: ({ children }: { children: unknown }) => children, useHasNewCheers: () => mockCheers }));
jest.mock('@/lib/account', () => ({ accountEnabled: true }));
jest.mock('@/components/home-toast', () => ({ HomeToast: () => null }));
jest.mock('@/components/startup-loading', () => ({ StartupLoading: () => null }));
jest.mock('expo-router', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const React = require('react');
  const Tabs = ({ children, ...props }: { children: unknown }) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    ({ reportRunStatus: mockReport, setSelecting: mockSelect } = React.useContext(require('@/state/home-tabs').HomeTabsContext));
    return React.createElement('TabsNavigator', props, children);
  };
  Tabs.Screen = function MockTabScreen() { return null; };
  return { Tabs, usePathname: () => mockPathname, useFocusEffect: (callback: () => unknown) => React.useEffect(callback, [callback]) };
});
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('../../modules/run-tracking/src/RunTracking', () => ({ get trackingEnabled() { return mockEnabled; }, Tracking: { state: jest.fn(), prepare: jest.fn(), start: jest.fn() } }));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const state = Tracking!.state as jest.Mock;
let renderer: ReactTestRenderer;
let listener: (value: AppStateStatus) => void;
const options = (name = 'internal-run') => renderer.root.find(node => node.props.name === name).props.options;
const { StartupLoading } = jest.requireMock('@/components/startup-loading');
const { HomeToast } = jest.requireMock('@/components/home-toast');
const navigator = () => renderer.root.findAll(node => node.props.backBehavior === 'initialRoute')[0].props;
const hidden = () => navigator().screenOptions.tabBarStyle.at(-1).display === 'none';
beforeEach(() => {
  jest.useFakeTimers(); jest.clearAllMocks(); mockEnabled = true; mockPathname = '/'; mockReady = true; mockCheers = false;
  Object.defineProperty(AppState, 'currentState', { configurable: true, writable: true, value: 'active' });
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, callback) => { listener = callback; return { remove: jest.fn() }; });
});
afterEach(async () => { await act(async () => renderer?.unmount()); jest.restoreAllMocks(); jest.useRealTimers(); });

test('library reads native status without starting GPS and keeps both tab destinations', async () => {
  state.mockResolvedValue({ summary: { status: 'running' } });
  await act(async () => { renderer = create(createElement(HomeTabs)); });
  expect(hidden()).toBe(false);
  expect(options().href).toBe('/internal-run');
  expect(options().tabBarLabel).toBe('측정 중');
  state.mockResolvedValue({ summary: { status: 'paused' } });
  await act(async () => { jest.advanceTimersByTime(5000); });
  expect(options().tabBarLabel).toBe('일시정지');
  expect(Tracking!.prepare).not.toHaveBeenCalled(); expect(Tracking!.start).not.toHaveBeenCalled();
});

test('an old library reply cannot overwrite the run screen after a tab switch', async () => {
  let resolve!: (value: unknown) => void;
  state.mockReturnValueOnce(new Promise(yes => { resolve = yes; }));
  await act(async () => { renderer = create(createElement(HomeTabs)); });
  mockPathname = '/internal-run';
  await act(async () => { renderer.update(createElement(HomeTabs)); });
  await act(async () => { mockReport('running'); });
  expect(hidden()).toBe(true);
  await act(async () => { resolve({ summary: { status: 'paused' } }); });
  expect(options().tabBarLabel).toBe('측정 중');
  expect(state).toHaveBeenCalledTimes(1);
});

test('fresh idle state exposes preparation tabs and leaving a running screen preserves its state', async () => {
  mockPathname = '/internal-run';
  await act(async () => { renderer = create(createElement(HomeTabs)); });
  expect(hidden()).toBe(true);
  await act(async () => { mockReport(null); });
  expect(hidden()).toBe(false);
  await act(async () => { mockReport('running'); });
  expect(hidden()).toBe(true);
  state.mockResolvedValue({ summary: { status: 'paused' } });
  mockPathname = '/';
  await act(async () => { renderer.update(createElement(HomeTabs)); });
  expect(hidden()).toBe(false);
  await act(async () => { mockReport('running'); });
  expect(options().tabBarLabel).toBe('일시정지');
});

test('background reads cannot publish an obsolete status and foregrounding refreshes it', async () => {
  let resolve!: (value: unknown) => void;
  state.mockReturnValueOnce(new Promise(yes => { resolve = yes; })).mockResolvedValue({ summary: null });
  await act(async () => { renderer = create(createElement(HomeTabs)); });
  await act(async () => { AppState.currentState = 'background'; listener('background'); jest.advanceTimersByTime(10000); });
  expect(state).toHaveBeenCalledTimes(1);
  await act(async () => { AppState.currentState = 'active'; listener('active'); });
  await act(async () => { resolve({ summary: { status: 'running' } }); });
  expect(options().tabBarLabel).toBe('러닝');
});

test('builds without tracking hide the running and diary tabs and never read native state', async () => {
  mockEnabled = false;
  await act(async () => { renderer = create(createElement(HomeTabs)); });
  expect(hidden()).toBe(false);
  expect([options().href, options('diary').href, options('runaries').href]).toEqual([null, null, '/runaries']);
  expect(state).not.toHaveBeenCalled(); expect(Tracking!.prepare).not.toHaveBeenCalled();
});

test('the five tabs are home, running, runaries, diary and me', async () => {
  state.mockResolvedValue({ summary: null });
  await act(async () => { renderer = create(createElement(HomeTabs)); });
  const tabs = ['index', 'internal-run', 'runaries', 'diary', 'me'];
  expect(tabs.map(name => options(name).title)).toEqual(['홈', '러닝', '러너리즈', '다이어리', '내 정보']);
  expect(options('runaries').tabBarAccessibilityLabel).toBe('러너리즈');
  mockCheers = true;
  await act(async () => { renderer.update(createElement(HomeTabs)); });
  expect(options('runaries').tabBarAccessibilityLabel).toBe('러너리즈, 새 응원 있음');
});

test('the tabs stay covered until login is checked, except on the running tab', async () => {
  state.mockResolvedValue({ summary: null });
  mockReady = false;
  await act(async () => { renderer = create(createElement(HomeTabs)); });
  expect(mockGate).toHaveBeenLastCalledWith(true);
  expect([hidden(), renderer.root.findAllByType(StartupLoading).length]).toEqual([true, 1]);
  mockPathname = '/internal-run';
  await act(async () => { renderer.update(createElement(HomeTabs)); });
  await act(async () => { mockReport(null); });
  expect(mockGate).toHaveBeenLastCalledWith(false);
  expect([hidden(), renderer.root.findAllByType(StartupLoading).length]).toEqual([false, 0]);
});

test('choosing what to delete gives the tab bar its place, and leaving a board tells so', async () => {
  state.mockResolvedValue({ summary: null });
  await act(async () => { renderer = create(createElement(HomeTabs)); });
  await act(async () => { mockSelect(true); });
  expect(hidden()).toBe(true);
  await act(async () => { mockSelect(false); });
  expect(hidden()).toBe(false);
  await act(async () => { tellBoardChange({ id: 'b1', type: 'left' }); });
  const notice = () => renderer.root.findByType(HomeToast).props;
  expect(notice().notice).toMatchObject({ title: '러너리즈에서 나감' });
  await act(async () => { notice().onHideNotice(notice().notice.key); });
  expect(notice().notice).toBeNull();
  mockPathname = '/diary';
  await act(async () => { renderer.update(createElement(HomeTabs)); });
  expect(notice().visible).toBe(false);
});

test('only the chosen tab draws the filled icon', async () => {
  state.mockResolvedValue({ summary: null });
  await act(async () => { renderer = create(createElement(HomeTabs)); });
  for (const name of ['index', 'internal-run', 'runaries', 'diary', 'me']) {
    const icon = (focused: boolean) => JSON.stringify(options(name).tabBarIcon({ color: '#fff', focused }));
    expect(icon(true)).toContain('"filled":true');
    expect(icon(false)).toContain('"filled":false');
  }
});
