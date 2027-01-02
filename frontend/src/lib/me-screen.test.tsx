import { act } from 'react';
import { create, type ReactTestRenderer } from 'react-test-renderer';
import { Alert, Linking, Switch, Text } from 'react-native';

import MeScreen from '../app/(home)/me';
import { HealthConsentSheet } from '../components/health-consent-sheet';
import { backupLine, permissionLine } from './me';

// FRD: account-login §2-1 내 정보 화면
const mockRouter = { push: jest.fn(), replace: jest.fn() };
jest.mock('expo-router', () => ({
  get router() { return mockRouter; }, useIsFocused: () => true,
  useFocusEffect: (callback: () => void | (() => void)) => {
    const React = jest.requireActual<typeof import('react')>('react');
    React.useEffect(callback, [callback]);
  },
}));
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { version: '1.3.0' } } }));
jest.mock('expo-symbols', () => ({ SymbolView: () => null }));
jest.mock('expo-image-picker', () => ({ getCameraPermissionsAsync: async () => ({}) }));
jest.mock('expo-media-library', () => ({ getPermissionsAsync: async () => ({}) }));
const mockPolicy = jest.fn();
jest.mock('@/components/policy-links', () => ({
  PolicyLink: () => null,
  usePolicy: (policy: string) => ({ title: policy === 'privacy' ? '개인정보 처리방침' : '서비스 이용약관', busy: false, open: () => mockPolicy(policy) }),
}));
let mockToken: string | null | undefined = 'tok';
jest.mock('@/state/my-boards', () => ({ useBoards: () => ({ token: mockToken }) }));
const mockFetchMe = jest.fn();
const mockForget = jest.fn(async () => {});
jest.mock('@/lib/account', () => ({ accountEnabled: true, fetchMe: (token: string) => mockFetchMe(token), forgetSession: () => mockForget() }));
const mockSave = jest.fn(async (_yes: boolean) => {});
jest.mock('@/lib/backup', () => ({
  answerHealthConsent: (yes: boolean) => mockSave(yes), stopBackup: jest.fn(async () => {}),
  useBackupState: () => ({ progress: null, remaining: 2, lastBackupAt: null, needsConsent: false }),
}));
let mockAnswer: 'yes' | 'no' | null = null;
jest.mock('@/lib/health-consent', () => ({ getHealthConsent: async () => mockAnswer }));
const mockToLogin = jest.fn();
jest.mock('@/lib/navigation', () => ({ goToLogin: () => mockToLogin() }));
jest.mock('@/lib/pending-delete', () => ({ leaveDeletes: jest.fn(async () => {}) }));
let mockPush: 'on' | 'off' | 'ask' | null = 'on';
const mockAllow = jest.fn(async () => { mockPush = 'on'; });
jest.mock('@/lib/push', () => ({ allowPush: () => mockAllow(), forgetPush: jest.fn(async () => {}), pushStatus: async () => mockPush }));
let mockPermissions: { title: string; status: string; reason: string }[] = [];
jest.mock('@/lib/tracking-permissions', () => ({ readAppPermissions: async () => ({ items: mockPermissions }) }));
let mockRun: Record<string, unknown> = {};
const mockTracking = {
  state: async () => mockRun,
  setWatchWorkoutEnabled: jest.fn(async (on: boolean) => { mockRun = { ...mockRun, watchWorkoutEnabled: on }; }),
  setHealthExportEnabled: jest.fn(async (_on: boolean) => {}),
};
jest.mock('../../modules/run-tracking/src/RunTracking', () => ({ trackingEnabled: true, get Tracking() { return mockTracking; } }));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let renderer: ReactTestRenderer;
const open = async () => { await act(async () => { renderer = create(<MeScreen />); }); };
const texts = () => renderer.root.findAllByType(Text).map((n) => [n.props.children].flat().join(''));
const labelled = (label: string) => renderer.root.findAll((n) => n.props.accessibilityLabel === label && typeof n.props.onPress === 'function')[0];
const press = async (label: string) => {
  let node = renderer.root.findAllByType(Text).find((n) => [n.props.children].flat().join('') === label)!.parent!;
  while (typeof node.props.onPress !== 'function') node = node.parent!;
  await act(async () => { node.props.onPress(); });
};
const sw = (label: string) => renderer.root.findAllByType(Switch).find((n) => n.props.accessibilityLabel === label)!.props;
const toggle = (label: string, value: boolean) => act(async () => { sw(label).onValueChange(value); });
const asking = () => renderer.root.findByType(HealthConsentSheet).props.visible;
const permission = (title: string, status: string) => ({ title, status, reason: '' });
const ALL_ON = [permission('위치', '정확한 위치 허용'), permission('동작 및 피트니스', '허용됨'), permission('카메라', '허용됨'), permission('사진 저장', '허용됨'), permission('건강 기록·워치 심박', '건강 앱에서 권한 확인')];

beforeEach(() => {
  jest.clearAllMocks();
  mockToken = 'tok'; mockAnswer = null; mockPush = 'on'; mockPermissions = ALL_ON;
  mockRun = { summary: null, watchWorkoutEnabled: true, healthExportEnabled: false };
  mockFetchMe.mockResolvedValue({ nickname: '서연', provider: 'APPLE' });
  mockSave.mockResolvedValue(undefined);
});
afterEach(async () => { await act(async () => renderer?.unmount()); jest.restoreAllMocks(); });

test('계정, 러닝 기록, 앱 설정, 안내를 한 화면에서 본다', async () => {
  await open();
  for (const word of ['내 정보', '서연', 'Apple로 로그인', '계정에 저장', '워치 운동 연동', '건강 앱 자동 저장', '모두 허용', '켜짐', '개인정보 처리방침', '서비스 이용약관', '로그아웃', '탈퇴', '버전 1.3.0']) {
    expect(texts()).toContain(word);
  }
  await act(async () => { labelled('서연, Apple로 로그인').props.onPress(); });
  expect(mockRouter.push).toHaveBeenLastCalledWith({ pathname: '/account/nickname', params: { current: '서연' } });
  await press('권한');
  expect(mockRouter.push).toHaveBeenLastCalledWith('/app-permissions');
  await press('서비스 이용약관');
  expect(mockPolicy).toHaveBeenCalledWith('terms');
});

test('로그인하지 않았으면 로그인으로 가는 줄이 보이고, 계정에 딸린 것은 없다', async () => {
  mockToken = null;
  await open();
  expect(mockFetchMe).not.toHaveBeenCalled();
  for (const word of ['계정에 저장', '로그아웃', '탈퇴']) expect(texts()).not.toContain(word);
  expect(texts()).toContain('워치 운동 연동');
  await press('로그인');
  expect(mockRouter.push).toHaveBeenCalledWith('/account/login');
});

test('계정 정보를 받지 못해도 다른 설정은 쓸 수 있고, 다시 시도한다', async () => {
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  mockFetchMe.mockRejectedValueOnce(new Error('offline'));
  await open();
  expect(texts()).toEqual(expect.arrayContaining(['계정 정보를 불러오지 못했어요', '계정에 저장', '로그아웃']));
  await press('다시 시도');
  expect(texts()).toContain('서연');
});

test('계정에 저장: 켤 때는 동의해야 켜지고, 끌 때는 바로 꺼진다. 저장하지 못하면 켜진 채로 둔다', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await open();
  await toggle('계정에 저장', true);
  expect([asking(), sw('계정에 저장').value, mockSave.mock.calls.length]).toEqual([true, false, 0]);
  await act(async () => { await renderer.root.findByType(HealthConsentSheet).props.onAnswer(true); });
  expect([asking(), sw('계정에 저장').value, mockSave.mock.calls]).toEqual([false, true, [[true]]]);
  mockSave.mockRejectedValueOnce(new Error('disk'));
  await toggle('계정에 저장', false);
  expect([sw('계정에 저장').value, alert.mock.calls.length]).toEqual([true, 1]);
  await toggle('계정에 저장', false);
  expect([asking(), sw('계정에 저장').value]).toEqual([false, false]);
});

test('워치와 건강 앱 스위치는 바로 바뀌고, 러닝하는 동안에는 잠긴다', async () => {
  await open();
  await toggle('워치 운동 연동', false);
  expect(mockTracking.setWatchWorkoutEnabled).toHaveBeenCalledWith(false);
  expect(sw('워치 운동 연동')).toMatchObject({ value: false, disabled: false });
  await act(async () => renderer.unmount());
  mockRun = { ...mockRun, summary: { status: 'running' } };
  await open();
  expect([sw('워치 운동 연동').disabled, sw('건강 앱 자동 저장').disabled, sw('계정에 저장').disabled]).toEqual([true, true, false]);
});

test('알림: 아직 묻지 않았으면 iOS 창을 띄우고, 물었으면 iOS 설정으로 보낸다', async () => {
  const settings = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  mockPush = 'ask';
  await open();
  expect(texts()).toContain('꺼짐');
  await press('알림');
  expect(mockAllow).toHaveBeenCalledTimes(1);
  expect(texts()).toContain('켜짐');
  await press('알림');
  expect(settings).toHaveBeenCalledWith('app-settings:notifications');
});

test('로그아웃은 백업하지 못한 기록을 알리고, 누르면 로그인 화면으로 간다', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await open();
  await press('로그아웃');
  expect(alert.mock.calls[0][1]).toContain('러닝 기록 2건');
  await act(async () => { alert.mock.calls[0][2]?.find((b) => b.text === '로그아웃')?.onPress?.(); });
  expect(mockForget).toHaveBeenCalledTimes(1);
  expect(mockToLogin).toHaveBeenCalledTimes(1);
});

test('계정에 저장 아래에는 지금 상태 한 줄만 보인다', () => {
  const now = new Date(2026, 11, 29, 22, 0);
  const at = (...when: [number, number, number, number, number]) => new Date(...when).getTime();
  const state = { progress: null, remaining: 0, lastBackupAt: null };
  expect(backupLine(false, { ...state, remaining: 2 }, now)).toBe('이미 저장한 기록은 탈퇴하면 지워져요');
  expect(backupLine(true, { ...state, progress: { done: 3, total: 16 }, remaining: 13 }, now)).toBe('백업 중 3/16');
  expect(backupLine(true, { ...state, remaining: 2, lastBackupAt: at(2026, 11, 29, 9, 12) }, now)).toBe('기록 2건은 인터넷에 연결되면 백업해요');
  expect(backupLine(true, { ...state, lastBackupAt: at(2026, 11, 29, 9, 12) }, now)).toBe('오늘 9시 12분에 백업함');
  expect(backupLine(true, { ...state, lastBackupAt: at(2026, 11, 23, 14, 3) }, now)).toBe('12월 23일 14시 3분에 백업함');
  expect(backupLine(true, { ...state, lastBackupAt: at(2025, 11, 23, 14, 3) }, now)).toBe('2025년 12월 23일 14시 3분에 백업함');
  expect(backupLine(true, state, now)).toBe('아직 백업한 기록이 없어요');
});

test('권한 줄은 모두 켰는지, 꺼진 것이 있는지만 알린다. 아직 묻지 않은 것은 꺼졌다고 하지 않는다', () => {
  expect(permissionLine(ALL_ON)).toBe('모두 허용');
  expect(permissionLine([...ALL_ON.slice(1), permission('위치', '대략적인 위치')])).toBe('꺼진 것 있음');
  expect(permissionLine([...ALL_ON.slice(1), permission('위치', '아직 요청하지 않음')])).toBe('');
  expect(permissionLine([])).toBe('');
});
