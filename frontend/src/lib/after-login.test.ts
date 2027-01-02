import { goAfterLogin } from '@/lib/after-login';
import { startFromHome } from '@/lib/navigation';
import { savePendingInvite } from '@/lib/pending-invite';

const mockStore = new Map<string, string>();
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: async (k: string) => mockStore.get(k) ?? null,
  setItem: async (k: string, v: string) => { mockStore.set(k, v); },
}));

// 맨 아래부터 쌓인 화면. router를 흉내 내 마지막에 무엇이 남는지 본다
let mockStack: string[] = [];
jest.mock('expo-router', () => ({
  router: {
    canDismiss: () => mockStack.length > 1,
    canGoBack: () => mockStack.length > 1,
    dismissAll: () => { mockStack = mockStack.slice(0, 1); },
    back: () => { mockStack = mockStack.slice(0, -1); },
    replace: (to: string) => { mockStack = [...mockStack.slice(0, -1), to]; },
    push: (to: string) => { mockStack = [...mockStack, to]; },
  },
}));

beforeEach(() => { mockStore.clear(); });

describe('로그인을 마친 뒤', () => {
  it('로그인 관문 위에서 초대를 열었어도 로그인 화면이 아래에 남지 않는다', async () => {
    await savePendingInvite({ id: 'abc', title: '한강 러너들' });
    mockStack = ['/account/login', '/drawing/invite/abc', '/account/login'];
    await goAfterLogin();
    expect(mockStack).toEqual(['/runaries', '/drawing/invite/abc']);
  });
  it('초대로 앱이 처음 열렸어도 러너리즈 탭이 아래에 있다', async () => {
    await savePendingInvite({ id: 'abc', title: '한강 러너들' });
    mockStack = ['/drawing/invite/abc', '/account/nickname'];
    await goAfterLogin();
    expect(mockStack).toEqual(['/runaries', '/drawing/invite/abc']);
  });
  it('초대가 없으면 홈만 남는다', async () => {
    mockStack = ['/account/login', '/drawing/invite/abc', '/account/login'];
    await goAfterLogin();
    expect(mockStack).toEqual(['/']);
  });
  it('나중에 하기도 홈으로 간다', () => {
    mockStack = ['/account/login'];
    startFromHome();
    expect(mockStack).toEqual(['/']);
  });
});
