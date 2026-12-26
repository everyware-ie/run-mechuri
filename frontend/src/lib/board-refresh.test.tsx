import { act } from 'react';
import { create, type ReactTestRenderer } from 'react-test-renderer';
import { AppState, type AppStateStatus } from 'react-native';

import { useBoard } from '@/hooks/use-board';
import { useMyBoards, type MyBoards } from '@/hooks/use-my-boards';
import { useToday } from '@/hooks/use-on-show';
import type { BoardPage } from './drawing';
import type { BoardSummary } from './runaries';

// FRD: group-drawing §1 불러오는 동안, §4 모인 화면. 앱을 나갔다 오거나 받는 중에 내렸을 때
jest.mock('expo-router', () => ({
  useFocusEffect: (callback: () => void | (() => void)) => {
    const React = jest.requireActual<typeof import('react')>('react');
    React.useEffect(callback, [callback]);
  },
}));
jest.mock('@/lib/account', () => ({ getSavedToken: async () => 'tok', request: jest.fn() }));
let mockList: BoardPage | null = null;
jest.mock('@/lib/drawing-cache', () => ({
  loadCachedBoard: async () => null, saveCachedBoard: async () => {}, forgetCachedBoard: async () => {},
  loadCachedList: async () => mockList, saveCachedList: async () => {},
}));
const mockBoards = jest.fn();
jest.mock('@/lib/drawing', () => ({ ...jest.requireActual<typeof import('./drawing')>('./drawing'), myBoards: (...a: unknown[]) => mockBoards(...a) }));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let listeners: ((s: AppStateStatus) => void)[] = [];
const go = (...states: AppStateStatus[]) => act(async () => { states.forEach((s) => [...listeners].forEach((l) => l(s))); });
let renderer: ReactTestRenderer;
function hook<T>(use: () => T) {
  const seen: { now: T } = { now: undefined as T };
  const Probe = () => { const value = use(); seen.now = value; return null; };
  return { seen, open: () => act(async () => { renderer = create(<Probe />); }) };
}
beforeEach(() => {
  mockList = null; mockBoards.mockReset(); listeners = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, l) => {
    listeners.push(l);
    return { remove: () => { listeners = listeners.filter((x) => x !== l); } } as never;
  });
});
afterEach(async () => { await act(async () => renderer?.unmount()); jest.useRealTimers(); });

it('앱을 나갔다 돌아오면 새로 받는다. 알림 센터를 내린 것으로는 받지 않는다', async () => {
  let filled = 1;
  const read = jest.fn(async () => ({ id: 'b', filled, cells: [] }) as never);
  const { seen, open } = hook(() => useBoard('b', read));
  await open();
  const first = seen.now.board;
  await go('inactive', 'active');
  expect(read).toHaveBeenCalledTimes(1);
  // 달라진 것이 없으면 보던 것을 그대로 둬서 경로를 다시 그리지 않는다
  await go('inactive', 'background', 'active');
  expect(read).toHaveBeenCalledTimes(2);
  expect(seen.now.board).toBe(first);
  filled = 2;
  await go('background', 'active');
  expect(seen.now.board?.filled).toBe(2);
});

it('열어 둔 채 날이 바뀌면 돌아왔을 때 오늘이 바뀐다', async () => {
  jest.useFakeTimers({ now: Date.parse('2026-12-26T14:59:00Z') });
  const { seen, open } = hook(useToday);
  await open();
  expect(seen.now).toBe('2026-12-26');
  jest.setSystemTime(Date.parse('2026-12-26T22:00:00Z'));
  await go('background', 'active');
  expect(seen.now).toBe('2026-12-27');
});

const ended = (id: string, startDate: string) => ({ id, startDate, endDate: startDate, filled: 1 }) as unknown as BoardSummary;
const first: BoardPage = { ongoing: [], ended: [ended('b', '2026-12-10')], next: '2026-12-10_b' };
const second: BoardPage = { ongoing: [], ended: [ended('a', '2026-12-01')], next: null };
const ids = (m: MyBoards) => m.page?.ended.map((b) => b.id);

it('새로 받는 중에 끝까지 내렸으면 다 받은 뒤 이어서 받는다', async () => {
  mockList = first;
  let answer = (_p: BoardPage) => {};
  mockBoards.mockImplementation((before?: string) => (before ? Promise.resolve(second) : new Promise((r) => { answer = r; })));
  const { seen, open } = hook(() => useMyBoards());
  await open();
  expect(ids(seen.now)).toEqual(['b']);
  await act(async () => { seen.now.loadMore(); });
  expect(mockBoards).toHaveBeenCalledTimes(1);
  await act(async () => { answer(first); });
  expect(mockBoards).toHaveBeenLastCalledWith('2026-12-10_b');
  expect(ids(seen.now)).toEqual(['b', 'a']);
});

it('이어서 받는 사이 앱을 나갔다 왔어도 뒤쪽이 이어진다', async () => {
  let more = (_p: BoardPage) => {};
  mockBoards.mockImplementation((before?: string) => (before ? new Promise((r) => { more = r; }) : Promise.resolve(first)));
  const { seen, open } = hook(() => useMyBoards());
  await open();
  await act(async () => { seen.now.loadMore(); });
  await go('background', 'active');
  await act(async () => { more(second); });
  expect(ids(seen.now)).toEqual(['b']);
  await act(async () => { more(second); });
  expect(ids(seen.now)).toEqual(['b', 'a']);
});
