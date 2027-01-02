import { act } from 'react';
import { create, type ReactTestRenderer } from 'react-test-renderer';

import { useHomeGate } from './use-home-gate';

// FRD: home-and-library §4 첫 실행, account-login §2 로그인 입구
const mockRouter = { replace: jest.fn() };
jest.mock('expo-router', () => ({
  get router() { return mockRouter; },
  useFocusEffect: (callback: () => void | (() => void)) => {
    const React = jest.requireActual<typeof import('react')>('react');
    React.useEffect(callback, [callback]);
  },
}));
let mockLoggedIn = false;
let mockLost = () => {};
const mockCheck = jest.fn(async () => true);
jest.mock('@/lib/account', () => ({ checkSession: () => mockCheck(), isLoggedIn: () => mockLoggedIn, onSessionLost: (tell: () => void) => { mockLost = tell; return () => {}; } }));
const mockBackup = jest.fn(async () => {});
jest.mock('@/lib/backup', () => ({ startBackup: () => mockBackup() }));
let mockConnected = true;
const mockMark = jest.fn(async () => {});
jest.mock('@/lib/connection-store', () => ({ hasConnectedOnce: async () => mockConnected, markConnectedOnce: () => mockMark() }));
let mockResults: unknown[] = [];
jest.mock('@/lib/results-store', () => ({ listResults: async () => mockResults }));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let renderer: ReactTestRenderer;
let ready: boolean;
function Probe({ active }: { active: boolean }) {
  const value = useHomeGate(active);
  return <Seen value={value} />;
}
const Seen = ({ value }: { value: boolean }) => { ready = value; return null; };
const open = async (active = true) => { await act(async () => { renderer = create(<Probe active={active} />); }); };
beforeEach(() => { jest.clearAllMocks(); mockLoggedIn = false; mockConnected = true; mockResults = []; mockCheck.mockResolvedValue(true); });
afterEach(async () => { await act(async () => renderer?.unmount()); });

it('로그인을 확인하면 열고, 방금 로그인하고 왔으면 다시 확인하지 않는다', async () => {
  await open();
  expect([ready, mockBackup.mock.calls.length, mockRouter.replace.mock.calls.length]).toEqual([true, 1, 0]);
  await act(async () => renderer.unmount());
  mockLoggedIn = true;
  await open();
  expect([ready, mockCheck.mock.calls.length]).toEqual([true, 1]);
});

it('처음 켠 사람은 첫 실행 안내로, 전부터 쓰던 사람은 그대로 들어간다', async () => {
  mockConnected = false;
  await open();
  expect(mockRouter.replace).toHaveBeenCalledWith('/connect');
  expect(ready).toBe(false);
  await act(async () => renderer.unmount());
  mockRouter.replace.mockClear(); mockResults = [{}];
  await open();
  expect([ready, mockMark.mock.calls.length, mockRouter.replace.mock.calls.length]).toEqual([true, 1, 0]);
});

it('로그인하지 않았거나 나중에 거절되면 로그인 화면으로 간다', async () => {
  mockCheck.mockResolvedValueOnce(false);
  await open();
  expect(mockRouter.replace).toHaveBeenCalledWith('/account/login');
  await act(async () => renderer.unmount());
  mockRouter.replace.mockClear();
  await open();
  expect(ready).toBe(true);
  mockCheck.mockResolvedValueOnce(false);
  await act(async () => { mockLost(); });
  expect(ready).toBe(false);
  expect(mockRouter.replace).toHaveBeenCalledWith('/account/login');
});

it('러닝 탭에서는 확인하지 않는다', async () => {
  mockConnected = false;
  await open(false);
  expect(mockRouter.replace).not.toHaveBeenCalled();
  expect(mockCheck).not.toHaveBeenCalled();
});
