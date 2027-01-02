import { act } from 'react';
import { create, type ReactTestRenderer } from 'react-test-renderer';

import { MyBoardsProvider, useBoards, useHasNewCheers } from '@/state/my-boards';
import { koreaToday, addDays, type BoardSummary } from './runaries';

// FRD: group-drawing §1 불러오는 동안, home-running-tabs §2 탭 구성(응원 점)
jest.mock('expo-router', () => ({ useFocusEffect: (callback: () => void | (() => void)) => {
  const React = jest.requireActual<typeof import('react')>('react');
  React.useEffect(callback, [callback]);
} }));
let mockToken: string | null = 'tok';
let mockLoggedIn = true;
jest.mock('@/lib/account', () => ({ accountEnabled: true, getSavedToken: async () => mockToken, isLoggedIn: () => mockLoggedIn }));
let mockGone = new Set<string>();
jest.mock('@/lib/pending-delete', () => { const state = {}; return { onDeleteState: () => () => {}, deleteState: () => Object.assign(state, { gone: mockGone }) }; });
const mockMine = { page: null as unknown, loading: false, slow: false, error: '', moreFailed: false, reload: jest.fn(), loadMore: jest.fn() };
const mockUse = jest.fn((_enabled: boolean) => mockMine);
jest.mock('@/hooks/use-my-boards', () => ({ useMyBoards: (enabled: boolean) => mockUse(enabled) }));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const today = koreaToday();
const board = (id: string, over: Partial<BoardSummary> = {}): BoardSummary => ({
  id, name: id, startDate: addDays(today, -5), endDate: addDays(today, 2), closesAt: '', closed: false, filled: 2, members: 3, mine: true, thumbs: [], ...over,
});
let renderer: ReactTestRenderer;
let boards: ReturnType<typeof useBoards>;
let cheers: boolean;
function Probe() { return <Seen boards={useBoards()} cheers={useHasNewCheers()} />; }
const Seen = (now: { boards: ReturnType<typeof useBoards>; cheers: boolean }) => { ({ boards, cheers } = now); return null; };
const view = (ready = true, tab = '/') => <MyBoardsProvider ready={ready} tab={tab}><Probe /></MyBoardsProvider>;
const open = async (ready = true, tab = '/') => { await act(async () => { renderer = create(view(ready, tab)); }); };
const go = (tab: string) => act(async () => { renderer.update(view(true, tab)); });
beforeEach(() => { jest.clearAllMocks(); mockToken = 'tok'; mockLoggedIn = true; mockGone = new Set(); mockMine.page = null; });
afterEach(async () => { await act(async () => renderer?.unmount()); });

it('로그인을 확인하기 전에는 묻지 않고, 로그인하지 않은 것으로도 보지 않는다', async () => {
  await open(false);
  expect([boards.token, boards.known]).toEqual([undefined, false]);
  expect(mockUse).not.toHaveBeenCalledWith(true);
  await act(async () => { renderer.update(view(true)); });
  expect(boards.token).toBe('tok');
  expect(mockUse).toHaveBeenLastCalledWith(true);
  await act(async () => renderer.unmount());
  mockToken = null; mockUse.mockClear();
  await open();
  expect(boards.token).toBeNull();
  expect(mockUse).not.toHaveBeenCalledWith(true);
});

it('진행 중인 것과 지난 것을 오늘 날짜로 나누고, 지운 것은 뺀다. 안 본 응원이 하나라도 있으면 점을 찍는다', async () => {
  mockMine.page = { ongoing: [board('늦음'), board('곧', { endDate: today }), board('어제', { endDate: addDays(today, -1) })], ended: [board('지난', { newCheers: 1 }), board('지움')], next: 'c' };
  mockGone = new Set(['board:지움']);
  await open();
  expect(boards.ongoing.map((b) => b.id)).toEqual(['곧', '늦음']);
  expect(boards.ended.map((b) => b.id)).toEqual(['어제', '지난']);
  expect([boards.known, boards.more, cheers]).toEqual([true, true, true]);
});

it('홈이나 러너리즈 탭으로 올 때만 새로 받는다', async () => {
  await open();
  await go('/diary'); await go('/drawing/b1'); await go('/diary');
  expect(mockMine.reload).not.toHaveBeenCalled();
  await go('/runaries');
  expect(mockMine.reload).toHaveBeenCalledTimes(1);
  await go('/drawing/b1'); await go('/runaries');
  expect(mockMine.reload).toHaveBeenCalledTimes(1);
  await go('/');
  expect(mockMine.reload).toHaveBeenCalledTimes(2);
});
