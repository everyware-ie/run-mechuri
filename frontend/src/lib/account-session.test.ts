// 로그인 FRD §2 로그인 입구: 앱을 열 때 저장된 로그인 확인
const mockStore: { token: string | null } = { token: null };
jest.mock('@react-native-async-storage/async-storage', () => jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('expo-secure-store', () => ({
  getItemAsync: async () => mockStore.token,
  setItemAsync: async (_key: string, value: string) => { mockStore.token = value; },
  deleteItemAsync: async () => { mockStore.token = null; },
}));

process.env.EXPO_PUBLIC_API_URL = 'http://server';
let answer: (status: number, body?: object) => void;
let fail: () => void;
let account: typeof import('./account');
const me = { nickname: '서연', provider: 'APPLE', token: 'new' };

beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  mockStore.token = 'old';
  global.fetch = jest.fn(() => new Promise((resolve, reject) => {
    answer = (status, body) => resolve({ ok: status === 200, status, json: async () => body } as Response);
    fail = () => reject(new Error('offline'));
  })) as typeof fetch;
  jest.resetModules();
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  account = require('./account');
});
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });

const settle = () => jest.advanceTimersByTimeAsync(0);

it('답이 빨리 오면 그대로 따른다', async () => {
  const check = account.checkSession();
  await settle();
  answer(200, me);
  await expect(check).resolves.toBe(true);
  expect(mockStore.token).toBe('new');
});

it('바로 거절하면 로그인 화면으로 보낸다', async () => {
  const check = account.checkSession();
  await settle();
  answer(401);
  await expect(check).resolves.toBe(false);
  expect(mockStore.token).toBeNull();
  expect(account.isLoggedIn()).toBe(false);
});

it('서버가 깨어나는 동안에는 저장된 로그인으로 먼저 열고, 새 토큰은 나중에 저장한다', async () => {
  const lost = jest.fn();
  account.onSessionLost(lost);
  const check = account.checkSession();
  await jest.advanceTimersByTimeAsync(3000);
  await expect(check).resolves.toBe(true);
  expect(account.isLoggedIn()).toBe(true);
  answer(200, me);
  await settle();
  expect(mockStore.token).toBe('new');
  expect(lost).not.toHaveBeenCalled();
});

it('먼저 연 뒤에 거절하면 로그인을 지우고 알린다. 다시 확인하면 로그인 화면으로 간다', async () => {
  const lost = jest.fn();
  account.onSessionLost(lost);
  const check = account.checkSession();
  await jest.advanceTimersByTimeAsync(3000);
  await check;
  answer(401);
  await settle();
  expect(lost).toHaveBeenCalledTimes(1);
  expect(account.isLoggedIn()).toBe(false);
  await expect(account.checkSession()).resolves.toBe(false);
});

it('먼저 연 뒤에 연결이 끊기면 로그인을 지우지 않는다', async () => {
  const check = account.checkSession();
  await jest.advanceTimersByTimeAsync(3000);
  await check;
  fail();
  await settle();
  expect(account.isLoggedIn()).toBe(true);
  expect(mockStore.token).toBe('old');
});

it('그사이 로그아웃했으면 늦은 답이 로그인을 되살리지 않는다', async () => {
  const check = account.checkSession();
  await jest.advanceTimersByTimeAsync(3000);
  await check;
  await account.forgetSession();
  answer(200, me);
  await settle();
  expect(mockStore.token).toBeNull();
});

it('그사이 다른 계정으로 로그인했으면 늦은 거절을 버린다', async () => {
  const lost = jest.fn();
  account.onSessionLost(lost);
  const check = account.checkSession();
  await jest.advanceTimersByTimeAsync(3000);
  await check;
  await account.completeLogin('other');
  answer(401);
  await settle();
  expect(mockStore.token).toBe('other');
  expect(lost).not.toHaveBeenCalled();
});
