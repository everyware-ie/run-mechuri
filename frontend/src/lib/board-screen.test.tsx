import { act } from 'react';
import { create, type ReactTestRenderer } from 'react-test-renderer';
import { Linking, ScrollView, Text } from 'react-native';

import BoardScreen from '../app/drawing/[id]';
import { onBoardChange, tellBoardChange } from './board-changes';
import type { BoardView, CellView } from './drawing';
import { koreaToday, addDays } from './runaries';

// FRD: group-drawing §4 모인 화면, §7 이름 바꾸기와 나가기, §8 한 번 더, §10 숨기기
const mockRouter = { push: jest.fn(), replace: jest.fn(), navigate: jest.fn(), back: jest.fn(), canGoBack: () => true, canDismiss: () => true, dismissAll: jest.fn() };
let mockParams: Record<string, string> = { id: 'b1' };
jest.mock('expo-router', () => ({
  get router() { return mockRouter; }, useIsFocused: () => true, useLocalSearchParams: () => mockParams, Stack: { Screen: () => null },
  useFocusEffect: (callback: () => void | (() => void)) => {
    const React = jest.requireActual<typeof import('react')>('react');
    React.useEffect(callback, [callback]);
  },
}));
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: async () => null, setItem: async () => {}, removeItem: async () => {} }));
jest.mock('@/components/board-cell', () => ({
  BoardCell: () => null, Seat: () => null, HIDDEN_HEIGHT: 74, cellHeight: (w: number) => w * 4 / 9,
}));
jest.mock('@/components/create-sheet', () => ({ CreateSheet: () => null }));
jest.mock('@/components/invite-sheet', () => ({ InviteSheet: () => null }));
jest.mock('@/components/rename-dialog', () => ({ RenameDialog: () => null }));
jest.mock('@/components/toast', () => ({ BottomToast: () => null }));
jest.mock('@/lib/account', () => ({ getSavedToken: async () => 'tok', request: jest.fn() }));
let mockCached: unknown = null;
const mockForget = jest.fn(async (_id: string) => {});
jest.mock('@/lib/drawing-cache', () => ({ loadCachedBoard: async () => mockCached, saveCachedBoard: async () => {}, forgetCachedBoard: (id: string) => mockForget(id) }));
const mockDelete = jest.fn();
jest.mock('@/lib/pending-delete', () => ({ requestDelete: (x: unknown) => mockDelete(x) }));
const mockClaim = jest.fn(async (_id: string) => true);
const mockAllow = jest.fn(async () => {});
jest.mock('@/lib/push', () => ({ claimPushAsk: (id: string) => mockClaim(id), allowPush: () => mockAllow() }));
const mockMarkSeen = jest.fn(async (_id: string) => {});
jest.mock('@/lib/seen-boards', () => ({ markSeen: (id: string) => mockMarkSeen(id) }));
const mockApi = { getBoard: jest.fn(), leaveBoard: jest.fn(), seeCheers: jest.fn(), unhideCell: jest.fn(), renameBoard: jest.fn() };
jest.mock('@/lib/drawing', () => ({
  ...jest.requireActual<typeof import('./drawing')>('./drawing'),
  getBoard: (...a: unknown[]) => mockApi.getBoard(...a), leaveBoard: (...a: unknown[]) => mockApi.leaveBoard(...a), seeCheers: (...a: unknown[]) => mockApi.seeCheers(...a),
  unhideCell: (...a: unknown[]) => mockApi.unhideCell(...a), renameBoard: (...a: unknown[]) => mockApi.renameBoard(...a),
}));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { DrawingError } = jest.requireActual<typeof import('./drawing')>('./drawing');
const { BoardCell, Seat } = jest.requireMock('@/components/board-cell');
const { CreateSheet } = jest.requireMock('@/components/create-sheet');
const { InviteSheet } = jest.requireMock('@/components/invite-sheet');
const { RenameDialog } = jest.requireMock('@/components/rename-dialog');
const { BottomToast } = jest.requireMock('@/components/toast');

const today = koreaToday();
const cell = (slot: number, over: Partial<CellView> = {}) => ({ slot, key: `${slot}0`, mine: false, hidden: false, name: `친구${slot}`, record: { startedAt: slot }, routeStyle: 'neon', cheers: [], ...over }) as unknown as CellView;
const me = (slot: number, over: Partial<CellView> = {}) => cell(slot, { mine: true, name: '서연', ...over });
const board = (over: Partial<BoardView> = {}): BoardView => ({
  id: 'b1', layout: 'ROWS_4', name: '한강 러너들', weekStart: '', startDate: addDays(today, -1), endDate: addDays(today, 5), closesAt: '', closed: false,
  members: 4, slots: 4, cells: [cell(1), me(2), cell(3)], waiting: [{ key: '9', name: '유진' }], myKey: '7', nextBoardId: null, ...over,
  filled: over.filled ?? (over.cells ?? [cell(1), me(2), cell(3)]).length,
});
const ended = (over: Partial<BoardView> = {}) => board({ closed: true, startDate: addDays(today, -10), endDate: addDays(today, -3), firstName: '한강 러너들', againWith: ['친구1', '유진'], ...over });
let renderer: ReactTestRenderer;
const open = async (b: BoardView | Error) => {
  mockApi.getBoard.mockImplementation(async () => { if (b instanceof Error) throw b; return b; });
  await act(async () => { renderer = create(<BoardScreen />); });
};
const texts = () => renderer.root.findAllByType(Text).map((n) => [n.props.children].flat().join(''));
const press = async (label: string) => {
  let node = renderer.root.findAllByType(Text).find((n) => [n.props.children].flat().join('') === label)!.parent!;
  while (typeof node.props.onPress !== 'function') node = node.parent!;
  await act(async () => { node.props.onPress(); });
};
const cells = () => renderer.root.findAllByType(BoardCell).map((n) => n.props);
const seats = () => renderer.root.findAllByType(Seat).map((n) => n.props);
const toast = () => renderer.root.findByType(BottomToast).props.toast;

beforeEach(() => {
  jest.clearAllMocks(); mockParams = { id: 'b1' }; mockCached = null;
  mockApi.leaveBoard.mockResolvedValue(undefined); mockApi.seeCheers.mockResolvedValue(board()); mockApi.unhideCell.mockResolvedValue(undefined);
});
afterEach(async () => { await act(async () => renderer?.unmount()); });

it('내 칸이 맨 위, 그다음 올린 순서대로 친구, 마지막이 아직 안 올린 친구다', async () => {
  await open(board());
  expect(cells().map((c) => c.cell.slot)).toEqual([2, 1, 3]);
  expect(seats()).toHaveLength(1);
  expect(seats()[0].name).toBe('유진');
  expect(seats()[0].onPress).toBeUndefined();
  expect(texts()).toEqual(expect.arrayContaining(['한강 러너들', '4명 중 3명 올림 · 5일 남음', '+ 초대', '저장하고 공유하기']));
  await press('저장하고 공유하기');
  expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/drawing/result', params: { id: 'b1' } });
});

it('안 올렸으면 내 자리가 맨 위이고, 자리와 아래 버튼 모두 올리기로 간다', async () => {
  await open(board({ cells: [cell(1), cell(3)] }));
  expect(seats()[0]).toMatchObject({ mine: true, name: '내 자리', text: '눌러서 러닝 올리기' });
  await act(async () => { seats()[0].onPress(); });
  await press('내 러닝 올리기');
  expect(mockRouter.push.mock.calls).toEqual([[{ pathname: '/drawing/pick', params: { id: 'b1' } }], [{ pathname: '/drawing/pick', params: { id: 'b1' } }]]);
  expect(texts()).not.toContain('저장하고 공유하기');
});

it('나만 올렸으면 초대가 아래 버튼이다', async () => {
  await open(board({ cells: [me(1)], members: 1, waiting: [] }));
  expect(texts()).toContain('친구 기다리는 중 · 5일 남음');
  expect(renderer.root.findByType(InviteSheet).props.visible).toBe(false);
  await press('친구 초대하기');
  expect(renderer.root.findByType(InviteSheet).props.visible).toBe(true);
  await act(async () => { renderer.root.findByType(InviteSheet).props.onCopied(true); });
  expect(toast().title).toBe('초대를 복사했어요');
});

it('시작 전에는 내 자리를 누를 수 없고 초대만 할 수 있다', async () => {
  await open(board({ cells: [], startDate: addDays(today, 3), endDate: addDays(today, 9) }));
  expect(seats()[0].onPress).toBeUndefined();
  expect(seats()[0].text).toContain('부터 올릴 수 있어요');
  expect(texts()).toContain('친구 초대하기');
  expect(texts()).not.toContain('내 러닝 올리기');
});

it('화면에 들어온 칸만 그리기 시작하고, 내리면 이어서 그린다', async () => {
  await open(board());
  expect(cells().map((c) => c.seen)).toEqual([false, false, false]);
  const scroll = renderer.root.findByType(ScrollView);
  const height = (750 - 32) * 4 / 9; // jest의 화면 너비 750
  const list = renderer.root.findAll((n) => typeof n.type === 'string' && typeof n.props.onLayout === 'function' && n.props.style?.gap === 12)[0];
  await act(async () => { scroll.props.onLayout({ nativeEvent: { layout: { height: height + 100 } } }); list.props.onLayout({ nativeEvent: { layout: { y: 60 } } }); });
  expect(cells().map((c) => c.seen)).toEqual([true, false, false]);
  await act(async () => { scroll.props.onScroll({ nativeEvent: { contentOffset: { y: 5000 } } }); });
  expect(cells().map((c) => c.seen)).toEqual([true, true, true]);
  await act(async () => { scroll.props.onScroll({ nativeEvent: { contentOffset: { y: 0 } } }); });
  expect(cells().map((c) => c.seen)).toEqual([true, true, true]);
});

it('처음 올리고 돌아오면 알림을 받을지 묻고, 알려 주세요를 누를 때만 iOS에 묻는다', async () => {
  await open(board());
  expect(mockClaim).not.toHaveBeenCalled();
  mockParams = { id: 'b1', uploaded: '1' };
  await act(async () => { renderer.update(<BoardScreen />); });
  expect(mockClaim).toHaveBeenCalledWith('b1');
  expect(texts()).toEqual(expect.arrayContaining(['친구가 올리면 알려 드릴까요?', '끝나기 전날과 완성됐을 때도 알림']));
  await press('괜찮아요');
  expect(mockAllow).not.toHaveBeenCalled();
  expect(texts()).not.toContain('친구가 올리면 알려 드릴까요?');
  await act(async () => renderer.unmount());
  await open(board());
  await press('알려 주세요');
  expect(mockAllow).toHaveBeenCalledTimes(1);
  expect(texts()).not.toContain('친구가 올리면 알려 드릴까요?');
});

it('보는 중에 알림이 오면 새로 받는다', async () => {
  await open(board());
  mockApi.getBoard.mockClear();
  await act(async () => { tellBoardChange({ id: 'other', type: 'news' }); });
  expect(mockApi.getBoard).not.toHaveBeenCalled();
  await act(async () => { tellBoardChange({ id: 'b1', type: 'news' }); });
  expect(mockApi.getBoard).toHaveBeenCalledTimes(1);
});

it('칸을 누르면 그 러닝을 열고, 숨긴 것은 다시 볼지 묻는다', async () => {
  await open(board({ cells: [cell(1, { hidden: true, record: null, name: null }), me(2), cell(3)] }));
  const tap = (slot: number) => act(async () => { const c = cells().find((x) => x.cell.slot === slot)!; c.onPress(c.cell); });
  await tap(2); await tap(3);
  expect(mockRouter.push.mock.calls.map((c) => [c[0].params.slot, c[0].params.cell])).toEqual([['me', undefined], ['3', '30']]);
  await tap(1);
  await press('다시 보기');
  expect(mockApi.unhideCell).toHaveBeenCalledWith('b1', expect.objectContaining({ slot: 1, key: '10' }));
  expect(mockApi.getBoard).toHaveBeenCalledTimes(2);
});

it('나가면 서버에서 나가고 러너리즈 탭으로 돌아가며 알린다', async () => {
  const heard = jest.fn();
  const stop = onBoardChange(heard);
  await open(board());
  await press('⋯');
  expect(texts()).toEqual(expect.arrayContaining(['이름 바꾸기', '나가기', '닫기']));
  expect(texts()).not.toContain('내 목록에서 삭제');
  await press('나가기');
  expect(texts()).toEqual(expect.arrayContaining(['한강 러너들에서\n나갈까요?', '올린 러닝도 함께 지워지고,\n친구들 화면에서도 사라져요.', '그대로 있을게요']));
  mockApi.leaveBoard.mockRejectedValueOnce(new DrawingError('NETWORK', 0));
  const leave = () => act(async () => {
    const nodes = renderer.root.findAllByType(Text).filter((n) => n.props.children === '나가기');
    let node = nodes[nodes.length - 1].parent!;
    while (typeof node.props.onPress !== 'function') node = node.parent!;
    node.props.onPress();
  });
  await leave();
  expect(mockRouter.dismissAll).not.toHaveBeenCalled();
  await leave();
  expect(mockForget).toHaveBeenCalledWith('b1');
  expect(mockRouter.dismissAll).toHaveBeenCalledTimes(1);
  expect(mockRouter.navigate).toHaveBeenCalledWith('/runaries');
  expect(heard).toHaveBeenCalledWith({ id: 'b1', type: 'left' });
  stop();
});

it('안 올리고 나갈 때는 내 자리가 사라진다고 알린다', async () => {
  await open(board({ cells: [cell(1)] }));
  await press('⋯'); await press('나가기');
  expect(texts()).toContain('내 자리가 사라져요.\n초대 링크로 다시 들어올 수 있어요.');
});

it('이름을 바꾸면 목록에도 알린다', async () => {
  const heard = jest.fn();
  const stop = onBoardChange(heard);
  await open(board());
  await press('⋯'); await press('이름 바꾸기');
  mockApi.renameBoard.mockResolvedValue({ name: '새벽 러너들' });
  await act(async () => { await renderer.root.findByType(RenameDialog).props.onSave('새벽 러너들'); });
  expect(mockApi.renameBoard).toHaveBeenCalledWith('b1', '새벽 러너들');
  expect(heard).toHaveBeenCalledWith({ id: 'b1', type: 'name', name: '새벽 러너들' });
  stop();
});

describe('끝난 것', () => {
  it('열어 보면 완성과 새 응원 표시를 떼고, 저장과 한 번 더를 둔다', async () => {
    await open(ended({ cells: [cell(1), me(2, { cheers: [{ name: '민준', kind: 'COOL', mine: false }] })] }));
    expect(mockMarkSeen).toHaveBeenCalledWith('b1');
    expect(mockApi.seeCheers).toHaveBeenCalledWith('b1');
    expect(texts()).toEqual(expect.arrayContaining(['2명 올림', '저장하고 공유하기', '같은 친구들과 한 번 더']));
    expect(texts()).not.toContain('+ 초대');
    await press('같은 친구들과 한 번 더');
    expect(renderer.root.findByType(CreateSheet).props).toMatchObject({ visible: true, again: { id: 'b1', name: '한강 러너들', friends: ['친구1', '유진'] } });
    await act(async () => { renderer.root.findByType(CreateSheet).props.onCreated({ id: 'n' }, 'again'); });
    expect(mockRouter.replace).toHaveBeenCalledWith({ pathname: '/drawing/[id]', params: { id: 'n', arrived: 'again' } });
  });

  it('안 올렸으면 내 자리도 친구들처럼 맨 아래에 둔다', async () => {
    await open(ended({ cells: [cell(1), cell(3)] }));
    expect(seats().map((s) => s.name)).toEqual(['유진', '나']);
    expect(seats().every((s) => !s.onPress && !s.mine)).toBe(true);
  });

  it('친구가 먼저 시작했으면 그것을 열고, 함께할 친구가 없으면 새로 시작한다', async () => {
    await open(ended({ nextBoardId: 'n' }));
    await press('새로 시작한 러너리즈 열기');
    expect(mockRouter.push).toHaveBeenCalledWith('/drawing/n');
    await act(async () => renderer.unmount());
    await open(ended({ cells: [me(1)], waiting: [], members: 1, againWith: [] }));
    expect(texts()).not.toContain('저장하고 공유하기');
    await press('새로 시작');
    expect(renderer.root.findByType(CreateSheet).props).toMatchObject({ visible: true, again: undefined });
  });

  it('나만 보는 이름은 한 번 더에 쓰지 않고, 함께 들어갈 친구만 보인다', async () => {
    // 친구3이 나를 숨겼다. 화면에는 보이지만 한 번 더에는 들어가지 않는다
    await open(ended({ name: '귀찮은 모임' }));
    expect(texts()).toContain('귀찮은 모임');
    await press('같은 친구들과 한 번 더');
    expect(renderer.root.findByType(CreateSheet).props.again).toEqual({ id: 'b1', name: '한강 러너들', friends: ['친구1', '유진'] });
  });

  it('기기에 둔 옛 모습이라 함께할 친구를 아직 모르면 한 번 더를 두지 않는다', async () => {
    mockCached = ended({ againWith: null, firstName: undefined });
    await open(new DrawingError('NETWORK', 0));
    expect(texts()).toContain('저장하고 공유하기');
    expect(texts()).not.toContain('같은 친구들과 한 번 더');
    expect(texts()).not.toContain('새로 시작');
  });

  it('내 목록에서 삭제하면 러너리즈 탭에서 되돌릴 수 있게 넘긴다', async () => {
    await open(ended());
    await press('⋯'); await press('내 목록에서 삭제');
    expect(mockRouter.navigate).toHaveBeenCalledWith('/runaries');
    expect(mockDelete).toHaveBeenCalledWith([{ kind: 'board', id: 'b1' }]);
  });
});

it('친구 러닝을 숨기고 돌아오면 되돌릴 수 있게 알린다', async () => {
  await open(board());
  await act(async () => { tellBoardChange({ id: 'other', type: 'hidden', slot: 1, name: '하늘' }); });
  expect(toast()).toBeNull();
  await act(async () => { tellBoardChange({ id: 'b1', type: 'hidden', slot: 1, key: '10', name: '민준' }); });
  expect(toast()).toMatchObject({ title: '민준님의 러닝 숨김', actionLabel: '되돌리기' });
  await act(async () => { toast().onAction(); });
  expect(mockApi.unhideCell).toHaveBeenCalledWith('b1', expect.objectContaining({ slot: 1, key: '10' }));
});

it('들어오면서 알릴 것이 있으면 토스트로 보인다', async () => {
  mockParams = { id: 'b1', arrived: 'already' };
  await open(board());
  expect(toast().title).toBe('친구가 먼저 시작했어요');
});

it('받지 못하면 다시 시도하게 하고, 저장된 것이 있으면 그것을 보인다', async () => {
  await open(new DrawingError('NETWORK', 0));
  expect(texts()).toContain('다시 시도');
  await act(async () => renderer.unmount());
  mockCached = board();
  await open(new DrawingError('NETWORK', 0));
  expect(cells()).toHaveLength(3);
  expect(texts().some((t) => t.startsWith('최신 내용을 불러오지 못했어요'))).toBe(true);
});

it('이미 나간 것이면 저장된 것도 보이지 않는다', async () => {
  mockCached = board();
  await open(new DrawingError('NOT_MEMBER', 403));
  expect(cells()).toHaveLength(0);
  expect(mockForget).toHaveBeenCalledWith('b1');
});

it('숨긴 러닝에서 팀에 문의할 수 있다', async () => {
  const url = jest.spyOn(Linking, 'openURL').mockResolvedValue(true as never);
  await open(board({ cells: [cell(1, { hidden: true, record: null, name: null }), me(2)] }));
  await act(async () => { const c = cells().find((x) => x.cell.hidden)!; c.onPress(c.cell); });
  await press('문의하기');
  expect(url).toHaveBeenCalledWith('mailto:team.mechuri@gmail.com');
});
