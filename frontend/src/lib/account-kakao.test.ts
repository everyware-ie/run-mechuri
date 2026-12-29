const mockLogin = jest.fn();
jest.mock('@react-native-async-storage/async-storage', () => jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@react-native-kakao/core', () => ({ initializeKakaoSDK: jest.fn().mockResolvedValue(undefined) }));
jest.mock('@react-native-kakao/user', () => ({ login: mockLogin, me: async () => ({ id: 42 }) }));

process.env.EXPO_PUBLIC_KAKAO_NATIVE_APP_KEY = 'test';
// 환경 변수 설정 뒤 모듈을 읽는다.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { signInWithKakao } = require('./account') as typeof import('./account');

test('기본 로그인은 SDK 기본값을 쓰고 다른 계정만 웹에서 다시 인증한다', async () => {
  mockLogin.mockResolvedValue({ accessToken: 'test' });
  await signInWithKakao();
  expect(mockLogin).toHaveBeenNthCalledWith(1);
  await expect(signInWithKakao('account')).resolves.toEqual({ provider: 'kakao', userId: '42', token: 'test' });
  expect(mockLogin).toHaveBeenNthCalledWith(2, { useKakaoAccountLogin: true, prompts: ['Login'] });
});

test('웹 로그인 취소는 실패로 처리하지 않는다', async () => {
  mockLogin.mockRejectedValueOnce({ code: 'Cancelled' });
  await expect(signInWithKakao('account')).resolves.toBeNull();
});
