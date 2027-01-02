import { act } from 'react';
import { create, type ReactTestRenderer } from 'react-test-renderer';
import { Text } from 'react-native';

import RunariesScreen from '../app/(home)/runaries';
import { deleteState, undoDelete } from './pending-delete';
import type { BoardSummary } from './runaries';

// FRD: group-drawing §1 진입 (러너리즈 탭)
const mockRouter = { push: jest.fn() };
jest.mock('expo-router', () => ({
  get router() { return mockRouter; }, Redirect: () => null, useIsFocused: () => true,
  useFocusEffect: (callback: () => void | (() => void)) => {
    const React = jest.requireActual<typeof import('react')>('react');
    React.useEffect(callback, [callback]);
  },
}));
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: async () => null, setItem: async () => {}, removeItem: async () => {} }));
let mockClip = '';
jest.mock('expo-clipboard', () => ({ getStringAsync: async () => mockClip }));
jest.mock('expo-symbols', () => ({ SymbolView: () => null }));
jest.mock('@/components/create-fab', () => ({ CreateFab: () => null, FAB_SPACE: 90 }));
jest.mock('@/components/create-sheet', () => ({ CreateSheet: () => null }));
jest.mock('@/components/rename-dialog', () => ({ RenameDialog: () => null }));
jest.mock('@/components/runaries-art', () => ({ ThumbStack: () => null, SampleArt: () => null, RUN_SAMPLE: [] }));
jest.mock('@/components/archive-tile', () => ({ ArchiveTile: () => null }));
jest.mock('@/lib/results-store', () => ({ deleteResult: jest.fn() }));
jest.mock('@/lib/seen-boards', () => ({ seenBoards: async () => new Set(), isFresh: () => false }));
jest.mock('@/lib/account', () => ({ accountEnabled: true, isLoggedIn: () => true }));
const mockRename = jest.fn();
jest.mock('@/lib/drawing', () => ({
  renameBoard: (...a: unknown[]) => mockRename(...a), removeFromList: jest.fn(),
  inviteIdFromText: (text: string) => (text.includes('invite/') ? text.split('invite/')[1] : null),
}));
const mockNotify = jest.fn();
const mockSelecting = jest.fn();
jest.mock('@/state/home-tabs', () => ({ TAB_BAR_HEIGHT: 58, useHomeTabs: () => ({ setSelecting: mockSelecting, notify: mockNotify }) }));
const mockBoards: Record<string, unknown> = {};
jest.mock('@/state/my-boards', () => ({ useBoards: () => mockBoards }));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { ArchiveTile } = jest.requireMock('@/components/archive-tile');
const { CreateFab } = jest.requireMock('@/components/create-fab');
const { RenameDialog } = jest.requireMock('@/components/rename-dialog');
const board = (id: string, over: Partial<BoardSummary> = {}): BoardSummary => ({
  id, name: id, startDate: '2026-12-15', endDate: '2026-12-25', closesAt: '', closed: false, filled: 2, members: 3, mine: true, thumbs: [], ...over,
});
let renderer: ReactTestRenderer;
const open = async () => { await act(async () => { renderer = create(<RunariesScreen />); }); };
const texts = () => renderer.root.findAllByType(Text).map((n) => [n.props.children].flat(3).filter((v) => typeof v === 'string' || typeof v === 'number').join(''));
const tiles = () => renderer.root.findAllByType(ArchiveTile).map((n) => n.props.item.id);
const press = async (label: string, last = false) => {
  const found = renderer.root.findAllByType(Text).filter((n) => [n.props.children].flat().join('') === label);
  let node = found[last ? found.length - 1 : 0].parent!;
  while (typeof node.props.onPress !== 'function') node = node.parent!;
  await act(async () => { node.props.onPress(); });
};

beforeEach(() => {
  jest.clearAllMocks(); mockClip = '';
  Object.assign(mockBoards, {
    known: true, more: false, token: 'tok', today: '2026-12-20', loading: false, slow: false, error: '', moreFailed: false, reload: jest.fn(), loadMore: jest.fn(),
    ongoing: [board('곧', { mine: false, endDate: '2026-12-21' }), board('응원', { newCheers: 2 })],
    ended: [board('지난1', { startDate: '2026-12-06' }), board('지난2', { startDate: '2026-11-29' }), board('지난3', { startDate: '2026-11-22' })],
  });
});
afterEach(async () => { await act(async () => { undoDelete(); renderer?.unmount(); }); });

it('진행 중인 것을 위에, 지난 러너리즈를 아래에 둔다', async () => {
  await open();
  expect(texts()).toEqual(expect.arrayContaining(['러너리즈', '초대 붙여 넣기', '진행 중', '2명 올림 · 1일 남음', '새 응원 2', '지난 러너리즈', '여기가 첫 기록이에요']));
  expect(tiles()).toEqual(['지난1', '지난2', '지난3']);
  await press('올리기');
  expect(mockRouter.push.mock.calls).toEqual([['/drawing/곧'], [{ pathname: '/drawing/pick', params: { id: '곧' } }]]);
});

it('로그인하지 않았으면 소개와 로그인 버튼을, 하나도 없으면 새로 시작을 보인다', async () => {
  Object.assign(mockBoards, { token: null, known: false, ongoing: [], ended: [] });
  await open();
  expect(texts()).not.toContain('새로 시작');
  expect(renderer.root.findAllByType(CreateFab)).toHaveLength(0);
  await press('로그인하고 시작하기');
  expect(mockRouter.push).toHaveBeenCalledWith('/account/login');
  await act(async () => renderer.unmount());
  Object.assign(mockBoards, { token: 'tok', known: true });
  await open();
  expect(texts()).toContain('새로 시작');
  expect(texts()).not.toContain('로그인하고 시작하기');
});

it('목록을 받기 전에는 하나도 없다고 하지 않는다', async () => {
  Object.assign(mockBoards, { known: false, ongoing: [], ended: [] });
  await open();
  expect(texts()).not.toContain('새로 시작');
  expect(renderer.root.findAll((n) => n.props.accessibilityLabel === '러너리즈 불러오는 중').length).toBeGreaterThan(0);
});

it('지난 것이 뒤에 더 있으면 개수를 쓰지 않고, 이어서 받지 못하면 다시 시도를 둔다', async () => {
  const label = () => renderer.root.findAllByType(Text).map((n) => n.props.accessibilityLabel).find((v) => v?.startsWith('지난 러너리즈'));
  await open();
  expect(label()).toBe('지난 러너리즈, 3개');
  await act(async () => renderer.unmount());
  Object.assign(mockBoards, { more: true, moreFailed: true });
  await open();
  expect(label()).toBe('지난 러너리즈');
  await press('다시 시도');
  expect(mockBoards.loadMore).toHaveBeenCalled();
});

it('새로 받지 못하면 보던 목록을 두고 알린다', async () => {
  Object.assign(mockBoards, { error: '인터넷 연결을 확인해 주세요' });
  await open();
  expect(texts()).toContain('최신 내용을 불러오지 못했어요');
  expect(tiles()).toHaveLength(3);
  await press('다시 시도');
  expect(mockBoards.reload).toHaveBeenCalled();
});

it('복사한 초대를 찾아 열고, 없으면 토스트로 알린다', async () => {
  await open();
  await press('초대 붙여 넣기');
  expect(mockNotify).toHaveBeenCalledWith({ title: '복사한 초대가 없어요', icon: 'none' });
  mockClip = '러너리즈 초대가 왔어요 runary://drawing/invite/abc';
  await press('초대 붙여 넣기');
  expect(mockRouter.push).toHaveBeenCalledWith('/drawing/invite/abc');
});

it('지난 것을 여러 개 골라 지우고, 고르는 동안 선택 자리에 취소를 둔다', async () => {
  await open();
  await press('선택');
  expect(mockSelecting).toHaveBeenLastCalledWith(true);
  for (const id of ['지난1', '지난3']) {
    const tile = renderer.root.findAllByType(ArchiveTile).find((n) => n.props.item.id === id)!;
    await act(async () => { tile.props.onPress(tile.props.item); });
  }
  expect(mockRouter.push).not.toHaveBeenCalled();
  await press('2개 삭제');
  expect(deleteState().pending?.items).toEqual([{ kind: 'board', id: '지난1' }, { kind: 'board', id: '지난3' }]);
  await press('선택'); await press('취소');
  expect(mockSelecting).toHaveBeenLastCalledWith(false);
});

it('지난 것의 점 세 개에서 이름을 바꾸거나 내 목록에서 지운다', async () => {
  await open();
  const more = () => act(async () => { const tile = renderer.root.findAllByType(ArchiveTile)[0]; tile.props.onMore(tile.props.item); });
  await more(); await press('이름 바꾸기');
  mockRename.mockResolvedValue({ name: '새 이름' });
  await act(async () => { await renderer.root.findByType(RenameDialog).props.onSave('새 이름'); });
  expect(mockRename).toHaveBeenCalledWith('지난1', '새 이름');
  expect(renderer.root.findAllByType(RenameDialog)).toHaveLength(0);
  await more(); await press('내 목록에서 삭제');
  expect(deleteState().pending?.items).toEqual([{ kind: 'board', id: '지난1' }]);
});
