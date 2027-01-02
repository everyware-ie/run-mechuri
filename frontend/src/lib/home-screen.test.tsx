import { act } from 'react';
import { create, type ReactTestRenderer } from 'react-test-renderer';
import { Text } from 'react-native';

import { HealthConsentSheet } from '../components/health-consent-sheet';
import HomeScreen from '../app/(home)/index';
import { deleteState, undoDelete } from './pending-delete';
import type { BoardSummary } from './runaries';

// FRD: home-and-library §1-1 화면 구성, §2 결과물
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
const mockFile = jest.fn(async (_path: string) => ({ exists: true }));
jest.mock('expo-file-system/legacy', () => ({ getInfoAsync: (path: string) => mockFile(path) }));
jest.mock('expo-symbols', () => ({ SymbolView: () => null }));
jest.mock('@/components/create-fab', () => ({ CreateFab: () => null, FAB_SPACE: 90 }));
jest.mock('@/components/home-empty', () => ({ HomeEmpty: () => null }));
jest.mock('@/components/recap-banner', () => ({ RecapBanner: () => null }));
jest.mock('@/components/runaries-art', () => ({ ThumbStack: () => null }));
jest.mock('@/components/archive-tile', () => ({ ArchiveTile: () => null }));
let mockDraft: unknown = null;
jest.mock('@/lib/draft-store', () => ({ getDraft: async () => mockDraft }));
let mockNeedsConsent = false;
jest.mock('@/lib/backup', () => ({ answerHealthConsent: jest.fn(), useBackupState: () => ({ needsConsent: mockNeedsConsent }) }));
jest.mock('@/lib/sample-run', () => ({ isSampleRun: () => false }));
const mockLoadDraft = jest.fn();
jest.mock('@/state/creation-flow', () => ({ useCreationFlow: () => ({ loadDraft: mockLoadDraft }) }));
const mockSelecting = jest.fn();
jest.mock('@/state/home-tabs', () => ({ TAB_BAR_HEIGHT: 58, useHomeTabs: () => ({ setSelecting: mockSelecting }) }));
let mockLoggedIn = true;
jest.mock('@/lib/account', () => ({ accountEnabled: true, isLoggedIn: () => mockLoggedIn }));
let mockInvite: { id: string } | null = null;
jest.mock('@/lib/pending-invite', () => ({ getPendingInvite: async () => mockInvite }));
let mockVideos: { id: string; runDate: string }[] | Promise<never> = [];
jest.mock('@/lib/results-store', () => ({ listResults: async () => [...await mockVideos], sameResults: (a: unknown[], b: unknown[]) => a.length === b.length && a.every((x, i) => x === b[i]), deleteResult: jest.fn() }));
jest.mock('@/lib/drawing', () => ({ removeFromList: jest.fn() }));
let mockBoards: { ongoing: unknown[]; token: string | null | undefined; today: string };
jest.mock('@/state/my-boards', () => ({ useBoards: () => mockBoards }));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { ArchiveTile } = jest.requireMock('@/components/archive-tile');
const { CreateFab } = jest.requireMock('@/components/create-fab');
const { HomeEmpty } = jest.requireMock('@/components/home-empty');
const { RecapBanner } = jest.requireMock('@/components/recap-banner');
const board = (id: string, endDate: string, over: Partial<BoardSummary> = {}): BoardSummary => ({
  id, name: id, startDate: '2026-12-01', endDate, closesAt: '', closed: false, filled: 2, members: 3, mine: false, thumbs: [], ...over,
});
let renderer: ReactTestRenderer;
const open = async () => { await act(async () => { renderer = create(<HomeScreen />); }); };
const tiles = () => renderer.root.findAllByType(ArchiveTile).map((n) => n.props.item.id);
const texts = () => renderer.root.findAllByType(Text).map((n) => [n.props.children].flat(3).filter((v) => typeof v === 'string').join(''));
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
  jest.clearAllMocks(); mockInvite = null; mockLoggedIn = true; mockNeedsConsent = false; mockDraft = null;
  mockVideos = [{ id: 'v1', runDate: '2026-12-10' }, { id: 'v2', runDate: '2026-11-28' }, { id: 'v3', runDate: '2026-12-01' }];
  mockBoards = { ongoing: [], token: 'tok', today: '2026-12-20' };
});
afterEach(async () => { await act(async () => { undoDelete(); renderer?.unmount(); }); });

it('내 영상을 러닝한 날이 늦은 것부터 달마다 보인다', async () => {
  await open();
  expect(tiles()).toEqual(['v1', 'v3', 'v2']);
  expect(texts()).toEqual(expect.arrayContaining(['2026년 12월', '2026년 11월', '여기가 첫 기록이에요']));
  await pick('v3');
  expect(mockRouter.push).toHaveBeenCalledWith('/result/v3');
});

it('영상을 읽기 전에는 비었다고 하지 않고, 하나도 없을 때만 소개를 보인다', async () => {
  mockVideos = new Promise<never>(() => {});
  await open();
  expect([renderer.root.findAllByType(HomeEmpty).length, renderer.root.findAllByType(CreateFab).length]).toEqual([0, 0]);
  await act(async () => renderer.unmount());
  mockVideos = [];
  await open();
  expect([renderer.root.findAllByType(HomeEmpty).length, renderer.root.findAllByType(CreateFab).length]).toEqual([1, 0]);
  expect(texts()).not.toContain('여기가 첫 기록이에요');
  await act(async () => { renderer.root.findByType(HomeEmpty).props.onPress(); });
  expect(mockRouter.push).toHaveBeenCalledWith('/record-selection');
});

it('내 차례인 러너리즈는 마감이 가장 가까운 것 하나만 보이고, 올리기로 바로 간다', async () => {
  mockBoards.ongoing = [board('늦음', '2026-12-31'), board('곧', '2026-12-22'), board('올림', '2026-12-21', { mine: true })];
  await open();
  expect(texts()).toEqual(expect.arrayContaining(['곧', '내 차례 · 2일 남음']));
  for (const other of ['늦음', '올림']) expect(texts()).not.toContain(other);
  await press('곧');
  expect(mockRouter.push.mock.calls).toEqual([['/drawing/곧']]);
  mockRouter.push.mockClear();
  await press('올리기');
  expect(mockRouter.push.mock.calls).toEqual([['/drawing/곧'], [{ pathname: '/drawing/pick', params: { id: '곧' } }]]);
});

it('여러 개를 골라 확인 창 없이 지우고, 되돌리면 같은 자리로 돌아온다', async () => {
  await open();
  await press('선택');
  expect(mockSelecting).toHaveBeenLastCalledWith(true);
  expect(renderer.root.findAllByType(CreateFab)).toHaveLength(0);
  await pick('v1'); await pick('v2'); await pick('v3'); await pick('v3');
  expect(mockRouter.push).not.toHaveBeenCalled();
  await press('2개 삭제');
  expect(tiles()).toEqual(['v3']);
  expect(mockSelecting).toHaveBeenLastCalledWith(false);
  expect(deleteState().pending?.items).toEqual([{ kind: 'video', id: 'v1' }, { kind: 'video', id: 'v2' }]);
  await act(async () => { undoDelete(); });
  expect(tiles()).toEqual(['v1', 'v3', 'v2']);
});

it('이어서 만들기는 편집을 열고, 배경이 사라졌으면 배경부터 다시 고르게 한다', async () => {
  const { Alert } = jest.requireActual<typeof import('react-native')>('react-native');
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  mockDraft = { run: { distanceMeters: 5240, date: '2026-12-10' }, backgroundImagePath: 'file:///bg.jpg', sourceResultId: 'v1', lastEditedAt: 'x' };
  await open();
  expect(texts()).toContain('5.24km · 12월 10일');
  await press('이어서 만들기');
  expect(mockLoadDraft).toHaveBeenCalledWith(expect.objectContaining({ backgroundImagePath: 'file:///bg.jpg', sourceResultId: 'v1' }));
  expect(mockRouter.push).toHaveBeenLastCalledWith('/edit');
  mockFile.mockResolvedValueOnce({ exists: false });
  await press('이어서 만들기');
  await act(async () => { alert.mock.calls[0][2]?.[0].onPress?.(); });
  expect(mockLoadDraft).toHaveBeenLastCalledWith(expect.objectContaining({ backgroundImagePath: null }));
  expect(mockRouter.push).toHaveBeenLastCalledWith('/background-selection');
  alert.mockRestore();
});

it('로그인하지 않았으면 리캡을 눌렀을 때 로그인으로 간다', async () => {
  await open();
  await act(async () => { renderer.root.findByType(RecapBanner).props.onPress(); });
  expect(mockRouter.push).toHaveBeenLastCalledWith('/recap');
  mockLoggedIn = false;
  await act(async () => { renderer.root.findByType(RecapBanner).props.onPress(); });
  expect(mockRouter.push).toHaveBeenLastCalledWith('/account/login');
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
