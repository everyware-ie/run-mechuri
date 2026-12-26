import { allowPush, boardIdOf, claimPushAsk, forgetPush, listenPush, syncPush } from './push';

// FRD: group-drawing §16 알림
let mockStore: Record<string, string> = {};
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: async (k: string) => mockStore[k] ?? null, setItem: async (k: string, v: string) => { mockStore[k] = v; }, removeItem: async (k: string) => { delete mockStore[k]; },
}));
let mockLogin: string | null = 'tok';
const mockRequest = jest.fn();
jest.mock('@/lib/account', () => ({ accountEnabled: true, getSavedToken: async () => mockLogin, request: (...a: unknown[]) => mockRequest(...a) }));
let mockStatus = 'undetermined';
let mockLast: unknown = null;
let mockTap: (r: unknown) => void = () => {};
let mockArrive: (n: unknown) => void = () => {};
const mockAsk = jest.fn(async (_options: unknown) => { mockStatus = 'granted'; });
const mockUnregister = jest.fn(async () => {});
jest.mock('expo-notifications', () => ({
  getPermissionsAsync: async () => ({ status: mockStatus, granted: mockStatus === 'granted' }),
  requestPermissionsAsync: (o: unknown) => mockAsk(o),
  getDevicePushTokenAsync: async () => ({ type: 'ios', data: 'abcd' }),
  unregisterForNotificationsAsync: () => mockUnregister(),
  setNotificationHandler: jest.fn(), clearLastNotificationResponse: () => { mockLast = null; },
  getLastNotificationResponse: () => mockLast,
  addNotificationResponseReceivedListener: (l: (r: unknown) => void) => { mockTap = l; return { remove: jest.fn() }; },
  addNotificationReceivedListener: (l: (n: unknown) => void) => { mockArrive = l; return { remove: jest.fn() }; },
}));
const push = (boardId: unknown, identifier = 'n1') => ({ date: 1, request: { identifier, content: { data: null }, trigger: { type: 'push', payload: { aps: {}, boardId } } } });

beforeEach(() => {
  mockStore = {}; mockLogin = 'tok'; mockStatus = 'undetermined'; mockLast = null;
  jest.clearAllMocks();
  mockRequest.mockResolvedValue({ ok: true, status: 204 });
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

test('처음 올린 다음과 그다음 러너리즈에서 한 번씩만 묻는다', async () => {
  expect(await claimPushAsk('a')).toBe(true);
  expect(await claimPushAsk('a')).toBe(false);
  expect(await claimPushAsk('b')).toBe(true);
  expect(await claimPushAsk('c')).toBe(false);
});
test.each(['granted', 'denied'])('iOS에서 이미 %s로 정했으면 묻지 않는다', async (status) => {
  mockStatus = status;
  expect(await claimPushAsk('a')).toBe(false);
  expect(mockStore).toEqual({});
});
test('알려 주세요를 누를 때만 iOS 허용 창을 띄우고, 허용하면 기기를 등록한다', async () => {
  await syncPush();
  expect(mockRequest).not.toHaveBeenCalled();
  expect(mockAsk).not.toHaveBeenCalled();
  await allowPush();
  expect(mockRequest).toHaveBeenCalledWith('/me/device', { method: 'PUT', token: 'tok', body: '{"token":"abcd"}' });
});
test('앱으로 돌아올 때마다 다시 등록하지 않고, 다른 계정으로 로그인하면 등록한다', async () => {
  mockStatus = 'granted'; mockLogin = 'other';
  await syncPush();
  await syncPush();
  expect(mockRequest).toHaveBeenCalledTimes(1);
  mockLogin = 'third';
  await syncPush();
  expect(mockRequest).toHaveBeenCalledTimes(2);
});
test('로그인하지 않았으면 등록하지 않고, 연결이 끊겨도 오류를 내지 않는다', async () => {
  mockStatus = 'granted'; mockLogin = null;
  await syncPush();
  expect(mockRequest).not.toHaveBeenCalled();
  mockLogin = 'fourth';
  mockRequest.mockRejectedValue(new TypeError('Network request failed'));
  await expect(syncPush()).resolves.toBeUndefined();
  expect(mockStore['push.device.v1']).toBeUndefined();
});
test('로그아웃하면 서버에서 지우고, 연결이 없어도 이 기기가 더는 받지 않는다', async () => {
  await forgetPush();
  expect(mockUnregister).not.toHaveBeenCalled();
  mockStatus = 'granted';
  await syncPush();
  mockRequest.mockRejectedValueOnce(new TypeError('Network request failed'));
  await expect(forgetPush()).resolves.toBeUndefined();
  expect(mockRequest).toHaveBeenLastCalledWith('/me/device', expect.objectContaining({ method: 'DELETE', token: 'tok', body: '{"token":"abcd"}' }));
  expect(mockUnregister).toHaveBeenCalledTimes(1);
  expect(mockStore['push.device.v1']).toBeUndefined();
});
test('알림에서 모인 화면을 찾고, 이상한 값은 버린다', () => {
  expect(boardIdOf(push('5f0c-11').request)).toBe('5f0c-11');
  expect(boardIdOf({ content: { data: { boardId: 'x1' } }, trigger: null })).toBe('x1');
  for (const bad of [undefined, 3, '', '../account', 'a/b', 'a'.repeat(65)]) expect(boardIdOf(push(bad).request)).toBeNull();
});
test('꺼진 앱을 알림으로 열어도 한 번만 연다', () => {
  mockLast = { notification: push('a') };
  const onOpen = jest.fn(), onArrive = jest.fn();
  const stop = listenPush({ onOpen, onArrive });
  mockTap({ notification: push('a') });
  expect(onOpen.mock.calls).toEqual([['a']]);
  expect(mockLast).toBeNull();
  mockTap({ notification: push('b', 'n2') });
  mockArrive(push('c', 'n3'));
  expect(onOpen.mock.calls).toEqual([['a'], ['b']]);
  expect(onArrive.mock.calls).toEqual([['c']]);
  stop();
});
