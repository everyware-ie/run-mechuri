import { act } from 'react';
import { create, type ReactTestRenderer } from 'react-test-renderer';
import { Text } from 'react-native';

import { HealthConsentSheet } from '../components/health-consent-sheet';
import HomeScreen from '../app/(home)/index';
import { deleteState, undoDelete } from './pending-delete';
import type { BoardSummary } from './runaries';

// FRD: group-drawing §1 진입 (보관함 카드, 목록, 삭제와 되돌리기)
const mockRouter = { push: jest.fn(), replace: jest.fn() };
jest.mock('expo-router', () => ({
  get router() { return mockRouter; }, useIsFocused: () => true,
  useFocusEffect: (callback: () => void | (() => void)) => {
    const React = jest.requireActual<typeof import('react')>('react');
    React.useEffect(callback, [callback]);
  },
}));
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: async () => null, setItem: async () => {}, removeItem: async () => {} }));
jest.mock('expo-file-system/legacy', () => ({}));
jest.mock('expo-symbols', () => ({ SymbolView: () => null }));
let mockClip = '';
jest.mock('expo-clipboard', () => ({ getStringAsync: async () => mockClip }));
jest.mock('@/components/startup-loading', () => ({ StartupLoading: () => null }));
jest.mock('@/components/create-sheet', () => ({ CreateSheet: () => null }));
jest.mock('@/components/internal-run-entry', () => ({ AppPermissionsLink: () => null }));
jest.mock('@/components/privacy-policy-link', () => ({ PrivacyPolicyLink: () => null }));
jest.mock('@/components/ui', () => ({ ThemedButton: () => null }));
jest.mock('@/components/runaries-card', () => ({ RunariesCard: jest.fn(() => null) }));
jest.mock('@/components/archive-tile', () => ({ ArchiveTile: () => null }));
jest.mock('@/components/toast', () => ({ BottomToast: () => null }));
jest.mock('@/lib/connection-store', () => ({ hasConnectedOnce: async () => true, markConnectedOnce: async () => {} }));
jest.mock('@/lib/draft-store', () => ({ getDraft: async () => null }));
let mockNeedsConsent = false;
jest.mock('@/lib/backup', () => ({ startBackup: async () => {}, useBackupState: () => ({ needsConsent: mockNeedsConsent }) }));
jest.mock('@/lib/sample-run', () => ({ isSampleRun: () => false }));
jest.mock('@/lib/seen-boards', () => ({ seenBoards: async () => new Set(), isFresh: () => false }));
jest.mock('@/state/creation-flow', () => ({ useCreationFlow: () => ({ loadDraft: jest.fn() }) }));
const mockSelecting = jest.fn();
jest.mock('@/state/home-tabs', () => ({ TAB_BAR_HEIGHT: 58, useHomeTabs: () => ({ setSelecting: mockSelecting }) }));
jest.mock('../../modules/run-tracking/src/RunTracking', () => ({ trackingEnabled: true }));
let mockLoggedIn = true;
let mockCheck = async () => true;
let mockLost = () => {};
jest.mock('@/lib/account', () => ({ accountEnabled: true, checkSession: () => mockCheck(), getSavedToken: async () => 'tok', isLoggedIn: () => mockLoggedIn, onSessionLost: (tell: () => void) => { mockLost = tell; return () => {}; } }));
let mockInvite: { id: string } | null = null;
jest.mock('@/lib/pending-invite', () => ({ getPendingInvite: async () => mockInvite }));
let mockVideos: { id: string; runDate: string }[] = [];
const mockDeleteResult = jest.fn(async (_id: string) => {});
jest.mock('@/lib/results-store', () => ({ listResults: async () => mockVideos, deleteResult: (id: string) => mockDeleteResult(id) }));
const mockRemove = jest.fn(async (_id: string) => {});
jest.mock('@/lib/drawing', () => ({
  DrawingError: class extends Error {}, errorText: () => '오류', renameBoard: jest.fn(), removeFromList: (id: string) => mockRemove(id),
  inviteIdFromText: (text: string) => (text.includes('invite/') ? text.split('invite/')[1] : null),
}));
const mockMine = { page: null as unknown, slow: false, loading: false, error: '', moreFailed: false, reload: jest.fn(), loadMore: jest.fn(), setName: jest.fn() };
jest.mock('@/hooks/use-my-boards', () => ({ useMyBoards: () => mockMine }));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { ArchiveTile } = jest.requireMock('@/components/archive-tile');
const { BottomToast } = jest.requireMock('@/components/toast');
const { RunariesCard } = jest.requireMock('@/components/runaries-card');
const ended = (id: string, startDate: string): BoardSummary => ({
  id, name: id, startDate, endDate: startDate, closesAt: '', closed: true, filled: 2, members: 2, mine: true, thumbs: [],
});
let renderer: ReactTestRenderer;
const open = async () => { await act(async () => { renderer = create(<HomeScreen />); }); };
const tiles = () => renderer.root.findAllByType(ArchiveTile).map((n) => n.props.item.id);
const toast = () => renderer.root.findByType(BottomToast).props.toast;
const press = async (label: string) => {
  let node = renderer.root.findAllByType(Text).find((n) => [n.props.children].flat().join('') === label)!.parent!;
  while (typeof node.props.onPress !== 'function') node = node.parent!;
  await act(async () => { node.props.onPress(); });
};
const pick = async (id: string) => {
  const tile = renderer.root.findAllByType(ArchiveTile).find((n) => n.props.item.id === id)!;
  await act(async () => { tile.props.onPress(tile.props.item); });
};

beforeEach(() => {
  jest.clearAllMocks(); mockClip = ''; mockInvite = null; mockLoggedIn = true; mockCheck = async () => true; mockNeedsConsent = false;
  mockVideos = [{ id: 'v1', runDate: '2026-12-10' }, { id: 'v2', runDate: '2026-12-01' }];
  Object.assign(mockMine, { page: { ongoing: [], ended: [ended('b1', '2026-12-05')], next: null }, error: '', moreFailed: false });
});
afterEach(async () => {
  await act(async () => { undoDelete(); renderer?.unmount(); });
});

it('방금 로그인하고 온 홈은 시작 화면을 다시 보이지 않는다', async () => {
  const { StartupLoading } = jest.requireMock('@/components/startup-loading');
  mockMine.page = null;
  act(() => { renderer = create(<HomeScreen />); });
  expect(renderer.root.findAllByType(StartupLoading)).toHaveLength(0);
  // 아직 읽지 않은 것을 없다고 말하지 않는다
  expect(renderer.root.findAllByType(Text).some((n) => n.props.children === '아직 만든 결과물이 없어요')).toBe(false);
  // 로그인 정보를 읽기 전에는 카드가 `새로 시작` 소개를 보이지 않고 기다린다
  expect(renderer.root.findByType(RunariesCard).props.boards).toBeNull();
  await act(async () => {});
  act(() => renderer.unmount());
  mockLoggedIn = false;
  act(() => { renderer = create(<HomeScreen />); });
  expect(renderer.root.findAllByType(StartupLoading)).toHaveLength(1);
  await act(async () => {});
});

it('지난 러너리즈를 받기 전에는 결과물이 없다고 하지 않는다', async () => {
  const says = () => renderer.root.findAllByType(Text).some((n) => n.props.children === '아직 만든 결과물이 없어요');
  mockVideos = [];
  mockMine.page = null;
  await open();
  expect(says()).toBe(false);
  await act(async () => renderer.unmount());
  mockMine.page = { ongoing: [], ended: [], next: null };
  await open();
  expect(says()).toBe(true);
});

it('먼저 연 뒤에 서버가 로그인을 거절하면 로그인 화면으로 간다', async () => {
  const { router } = jest.requireMock('expo-router');
  await open();
  expect(router.replace).not.toHaveBeenCalled();
  mockLoggedIn = false;
  mockCheck = async () => false;
  await act(async () => { mockLost(); });
  expect(router.replace).toHaveBeenCalledWith('/account/login');
});

it('앱을 새로 켜고 로그인을 확인하는 동안 읽은 것으로 소개를 보이지 않는다', async () => {
  mockMine.page = null;
  mockLoggedIn = false;
  let finish = () => {};
  mockCheck = () => new Promise((resolve) => { finish = () => { mockLoggedIn = true; resolve(true); }; });
  await open();
  await act(async () => { finish(); });
  const boards = RunariesCard.mock.calls.map((call: [{ boards: unknown }]) => call[0].boards);
  expect(boards.length).toBeGreaterThan(0);
  expect(boards.every((b: unknown) => b === null)).toBe(true);
});

it('내 영상과 지난 러너리즈를 최신순으로 섞고, 탭으로 가른다', async () => {
  await open();
  expect(tiles()).toEqual(['v1', 'b1', 'v2']);
  await press('러너리즈');
  expect(tiles()).toEqual(['b1']);
  await press('내 영상');
  expect(tiles()).toEqual(['v1', 'v2']);
});

it('여러 개를 골라 확인 창 없이 지우고, 되돌리면 같은 자리로 돌아온다', async () => {
  await open();
  await press('선택');
  expect(mockSelecting).toHaveBeenLastCalledWith(true);
  await pick('v1'); await pick('b1'); await pick('v2'); await pick('v2');
  expect(mockRouter.push).not.toHaveBeenCalled();
  await press('2개 삭제');
  expect(tiles()).toEqual(['v2']);
  expect(mockSelecting).toHaveBeenLastCalledWith(false);
  expect(toast()).toMatchObject({ title: '2개 삭제됨', actionLabel: '되돌리기' });
  await act(async () => { toast().onAction(); });
  expect(tiles()).toEqual(['v1', 'b1', 'v2']);
  expect(mockDeleteResult).not.toHaveBeenCalled();
  expect(mockRemove).not.toHaveBeenCalled();
});

it('토스트가 닫히면 그때 실제로 지운다', async () => {
  await open();
  await press('선택');
  await pick('b1');
  await press('1개 삭제');
  expect(toast().title).toBe('내 목록에서 1개 삭제됨');
  await act(async () => { renderer.root.findByType(BottomToast).props.onHide(toast().key); });
  expect(mockRemove).toHaveBeenCalledWith('b1');
  expect(deleteState().pending).toBeNull();
  expect(toast()).toBeNull();
});

it('한 가지만 있으면 탭을 보이지 않는다', async () => {
  Object.assign(mockMine, { page: { ongoing: [], ended: [], next: null } });
  mockVideos = [{ id: 'v3', runDate: '2026-12-10' }];
  await open();
  const labels = renderer.root.findAllByType(Text).map((n) => [n.props.children].flat().join(''));
  expect(labels).not.toContain('전체');
  expect(labels).toContain('선택');
});

it('러너리즈를 받지 못해도 내 영상은 보이고, 실패는 카드 한 곳에서만 알린다', async () => {
  Object.assign(mockMine, { page: null, error: '오류' });
  await open();
  expect(tiles()).toEqual(['v1', 'v2']);
  expect(renderer.root.findByType(RunariesCard).props.error).toBe('오류');
  expect(renderer.root.findAllByType(Text).some((n) => n.props.children === '다시 시도')).toBe(false);
});

it('이어서 받다가 실패하면 목록 위에 다시 시도를 둔다', async () => {
  Object.assign(mockMine, { page: { ongoing: [], ended: [ended('b5', '2026-12-05')], next: 'c' }, moreFailed: true });
  await open();
  expect(tiles()).toEqual(['v1', 'b5', 'v2']);
  await press('다시 시도');
  expect(mockMine.loadMore).toHaveBeenCalled();
});

it('복사한 초대를 찾아 열고, 없으면 토스트로 알린다', async () => {
  await open();
  await act(async () => { renderer.root.findByType(RunariesCard).props.onPaste(); });
  expect(toast().title).toBe('복사한 초대가 없어요');
  mockClip = '러너리즈 초대가 왔어요 runary://drawing/invite/abc';
  await act(async () => { renderer.root.findByType(RunariesCard).props.onPaste(); });
  expect(mockRouter.push).toHaveBeenCalledWith('/drawing/invite/abc');
});

it('로그인하기 전에 누른 초대가 있으면 이어서 연다', async () => {
  mockInvite = { id: 'b9' };
  await open();
  expect(mockRouter.push).toHaveBeenCalledWith('/drawing/invite/b9');
});

it('올릴 러닝 기록이 있으면 저장해도 되는지 묻고, 닫으면 이번에는 다시 묻지 않는다. 초대를 받고 온 길이면 초대가 먼저다', async () => {
  const sheet = () => renderer.root.findByType(HealthConsentSheet).props;
  mockNeedsConsent = true;
  await open();
  expect(sheet().visible).toBe(true);
  await act(async () => { sheet().onClose(); });
  expect(sheet().visible).toBe(false);
  act(() => renderer.unmount());
  mockInvite = { id: 'b9' };
  await open();
  expect(sheet().visible).toBe(false);
  expect(mockRouter.push.mock.calls).toEqual([['/drawing/invite/b9']]);
});
