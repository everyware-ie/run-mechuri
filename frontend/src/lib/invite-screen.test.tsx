import { act } from 'react';
import { create, type ReactTestRenderer } from 'react-test-renderer';
import { Text } from 'react-native';

import InviteScreen from '../app/drawing/invite/[id]';
import type { Preview } from './drawing';

// FRD: group-drawing §3 초대받은 화면
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true };
let mockFocus: () => void;
const mockNavigation = { getState: jest.fn((): unknown => undefined), dispatch: jest.fn() };
jest.mock('expo-router', () => ({
  get router() { return mockRouter; }, useIsFocused: () => true, useNavigation: () => mockNavigation,
  useLocalSearchParams: () => ({ id: 'b1' }),
  useFocusEffect: (callback: () => void | (() => void)) => {
    const React = jest.requireActual<typeof import('react')>('react');
    const [n, setN] = React.useState(0);
    mockFocus = () => setN((v) => v + 1);
    React.useEffect(callback, [callback, n]);
  },
}));
jest.mock('@/components/screen-header', () => ({ ScreenHeader: () => null }));
jest.mock('@/components/runaries-art', () => ({ SampleArt: () => null, INVITE_SAMPLE: [], RUN_SAMPLE: [] }));
jest.mock('@/components/create-sheet', () => ({ CreateSheet: () => null }));
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
let mockToken: string | null = null;
const mockForget = jest.fn(async () => {});
jest.mock('@/lib/account', () => ({ getSavedToken: async () => mockToken, forgetSession: () => mockForget() }));
const mockConnected = jest.fn(async () => {});
jest.mock('@/lib/connection-store', () => ({ markConnectedOnce: () => mockConnected() }));
jest.mock('@/lib/pending-delete', () => ({ keepBoard: jest.fn() }));
let mockPending: { id: string; title: string } | null = null;
jest.mock('@/lib/pending-invite', () => ({
  getPendingInvite: async () => mockPending,
  savePendingInvite: async (v: { id: string; title: string }) => { mockPending = v; },
  clearPendingInvite: async () => { mockPending = null; },
}));
const mockPreview = jest.fn();
const mockJoin = jest.fn();
jest.mock('@/lib/drawing', () => {
  class DrawingError extends Error {
    code: string; status: number;
    constructor(mockCode: string, mockStatus: number) { super(mockCode); this.code = mockCode; this.status = mockStatus; }
  }
  return {
    DrawingError, MAX_CELLS: 10, errorText: () => '오류', getPreview: (id: string) => mockPreview(id), joinBoard: (id: string) => mockJoin(id),
  };
});
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const preview = (over: Partial<Preview> = {}): Preview => ({
  inviter: '민준', layout: 'ROWS_4', name: '한강 러너들', startDate: '2020-01-01', endDate: '2099-01-03', weekStart: '2020-01-01',
  closesAt: '', closed: false, filled: 2, members: 3, full: false, member: false, ...over,
} as Preview);
let renderer: ReactTestRenderer;
const flat = (v: unknown): string => (Array.isArray(v) ? v.map(flat).join('') : typeof v === 'string' || typeof v === 'number' ? String(v) : '');
const texts = () => renderer.root.findAllByType(Text).map((n) => flat(n.props.children));
const press = async (label: string) => {
  const button = renderer.root.findAll((n) => typeof n.props.title === 'string' && n.props.title === label && typeof n.props.onPress === 'function')[0];
  await act(async () => { button.props.onPress(); });
};
const open = async () => { await act(async () => { renderer = create(<InviteScreen />); }); };

beforeEach(() => {
  jest.clearAllMocks(); mockToken = null; mockPending = null;
  mockPreview.mockResolvedValue(preview()); mockJoin.mockResolvedValue(undefined);
});
afterEach(async () => { await act(async () => renderer?.unmount()); });

it('로그인하지 않아도 초대가 보이고, 함께할게요를 누르면 초대를 기억한 채 로그인으로 간다', async () => {
  await open();
  expect(texts()).toContain('민준님이 러너리즈에\n초대했어요');
  await press('함께할게요');
  expect(mockJoin).not.toHaveBeenCalled();
  expect(mockPending).toEqual({ id: 'b1', title: '한강 러너들' });
  expect(mockConnected).toHaveBeenCalled();
  expect(mockRouter.push).toHaveBeenCalledWith('/account/login');
});

it('로그인을 마치고 돌아오면 다시 누르지 않아도 함께하고 바로 올리기로 간다', async () => {
  await open();
  await press('함께할게요');
  mockRouter.push.mockClear();
  mockToken = 'tok';
  await act(async () => { mockFocus(); });
  expect(mockJoin).toHaveBeenCalledWith('b1');
  expect(mockRouter.replace).toHaveBeenCalledWith('/drawing/b1');
  expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/drawing/pick', params: { id: 'b1' } });
  expect(mockPending).toBeNull();
});

it('로그인을 취소하고 돌아오면 초대 화면에 머물고, 기억한 초대는 잊는다', async () => {
  await open();
  await press('함께할게요');
  await act(async () => { mockFocus(); });
  expect(mockJoin).not.toHaveBeenCalled();
  expect(mockPending).toBeNull();
  expect(texts()).toContain('함께할게요');
});

it('로그인하는 사이 끝났으면 함께하지 않고 끝난 초대를 보인다', async () => {
  mockToken = 'tok'; mockPending = { id: 'b1', title: '한강 러너들' };
  mockPreview.mockResolvedValue(preview({ closed: true }));
  await open();
  expect(mockJoin).not.toHaveBeenCalled();
  expect(texts()).toContain('끝난 초대예요');
});

it('로그인하고 돌아와 초대를 못 불러오면 기억을 바로 지워 홈이 다시 열지 않고, 다시 시도하면 이어서 함께한다', async () => {
  mockToken = 'tok'; mockPending = { id: 'b1', title: '한강 러너들' };
  mockPreview.mockRejectedValueOnce(new Error('끊김'));
  await open();
  expect(mockPending).toBeNull();
  expect(mockJoin).not.toHaveBeenCalled();
  await press('다시 시도');
  expect(mockJoin).toHaveBeenCalledWith('b1');
  expect(mockRouter.replace).toHaveBeenCalledWith('/drawing/b1');
});

it('지워진 러너리즈의 초대면 다시 시도 대신 닫기를 둔다', async () => {
  const { DrawingError } = jest.requireMock('@/lib/drawing');
  mockPreview.mockRejectedValue(new DrawingError('NO_BOARD', 404));
  await open();
  expect(texts()).not.toContain('다시 시도');
  await press('닫기');
  expect(mockPreview).toHaveBeenCalledTimes(1);
});

it('누르는 순간 자리가 찼으면 자리가 찼다고 보인다', async () => {
  mockToken = 'tok';
  const { DrawingError } = jest.requireMock('@/lib/drawing');
  mockJoin.mockRejectedValue(new DrawingError('FULL', 409));
  await open();
  await press('함께할게요');
  expect(texts()).toContain('자리가 모두 찼어요');
  expect(texts()).toContain('새로 시작');
});

it('이미 함께하고 있으면 끝났어도 열 수 있고 올리기로 보내지 않는다', async () => {
  mockToken = 'tok';
  mockPreview.mockResolvedValue(preview({ closed: true, member: true }));
  await open();
  await press('열기');
  expect(mockJoin).toHaveBeenCalledWith('b1');
  expect(mockRouter.replace).toHaveBeenCalledWith('/drawing/b1');
  expect(mockRouter.push).not.toHaveBeenCalled();
});

it('아직 시작 전이면 함께한 뒤 모인 화면으로 간다', async () => {
  mockToken = 'tok';
  mockPreview.mockResolvedValue(preview({ startDate: '2098-12-28' }));
  await open();
  await press('함께할게요');
  expect(mockRouter.replace).toHaveBeenCalledWith('/drawing/b1');
  expect(mockRouter.push).not.toHaveBeenCalled();
});

it('저장된 로그인이 만료됐으면 로그인하지 않은 사람과 같다', async () => {
  mockToken = 'old';
  const { DrawingError } = jest.requireMock('@/lib/drawing');
  mockJoin.mockRejectedValue(new DrawingError('UNKNOWN', 401));
  await open();
  await press('함께할게요');
  expect(mockForget).toHaveBeenCalled();
  expect(mockRouter.push).toHaveBeenCalledWith('/account/login');
});

it('탭 위에서 초대를 열면 바로 아래 탭을 러너리즈로 바꿔 두어, 뒤로 가면 러너리즈 탭이다', async () => {
  mockNavigation.getState.mockReturnValue({ routes: [{ name: '(home)', state: { key: 'tabs-1', routes: [] } }, { name: 'drawing/invite/[id]' }] });
  await open();
  expect(mockNavigation.dispatch).toHaveBeenCalledWith({ type: 'JUMP_TO', payload: { name: 'runaries' }, target: 'tabs-1' });
  await act(async () => renderer.unmount());
  mockNavigation.dispatch.mockClear();
  mockNavigation.getState.mockReturnValue({ routes: [{ name: 'drawing/invite/[id]' }] });
  await open();
  expect(mockNavigation.dispatch).not.toHaveBeenCalled();
});
