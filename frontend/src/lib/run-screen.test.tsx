import { act } from 'react';
import { create, type ReactTestRenderer } from 'react-test-renderer';
import { Text } from 'react-native';

import RunScreen from '../app/drawing/run';
import { onBoardChange } from './board-changes';
import type { BoardView, CellView, Cheer } from './drawing';

// FRD: group-drawing §7 내 러닝, §10 신고·숨기기, §15 응원
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true };
let mockParams: { id: string; slot: string; cell?: string } = { id: 'b1', slot: '1' };
jest.mock('expo-router', () => ({
  get router() { return mockRouter; }, useIsFocused: () => true, useLocalSearchParams: () => mockParams, Stack: { Screen: () => null },
  useFocusEffect: (callback: () => void | (() => void)) => {
    const React = jest.requireActual<typeof import('react')>('react');
    React.useEffect(callback, [callback]);
  },
}));
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('@/components/board-cell', () => ({ RunFace: () => null }));
jest.mock('@/components/toast', () => ({ BottomToast: () => null }));
jest.mock('@/lib/account', () => ({ getSavedToken: async () => 'tok', request: jest.fn() }));
const mockSave = jest.fn(async (_b: unknown) => {});
jest.mock('@/lib/drawing-cache', () => ({ loadCachedBoard: async () => null, saveCachedBoard: (b: unknown) => mockSave(b), forgetCachedBoard: async () => {} }));
const mockApi = {
  getBoard: jest.fn(), seeCheers: jest.fn(), putCheer: jest.fn(), dropCheer: jest.fn(), hideCell: jest.fn(), reportCell: jest.fn(), removeCell: jest.fn(),
};
jest.mock('@/lib/drawing', () => ({
  ...jest.requireActual<typeof import('./drawing')>('./drawing'),
  getBoard: (...a: unknown[]) => mockApi.getBoard(...a), seeCheers: (...a: unknown[]) => mockApi.seeCheers(...a),
  putCheer: (...a: unknown[]) => mockApi.putCheer(...a), dropCheer: (...a: unknown[]) => mockApi.dropCheer(...a),
  hideCell: (...a: unknown[]) => mockApi.hideCell(...a), reportCell: (...a: unknown[]) => mockApi.reportCell(...a), removeCell: (...a: unknown[]) => mockApi.removeCell(...a),
}));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { DrawingError } = jest.requireActual<typeof import('./drawing')>('./drawing');
const { BottomToast } = jest.requireMock('@/components/toast');
const cheer = (name: string, kind: Cheer['kind'] = 'COOL'): Cheer => ({ name, kind, mine: false });
const cell = (slot: number, over: Partial<CellView> = {}) => ({ slot, key: `${slot}0`, mine: false, hidden: false, name: '민준', record: { startedAt: slot }, cheers: [], ...over }) as unknown as CellView;
const board = (cells: CellView[], over: Partial<BoardView> = {}) => ({ id: 'b1', closed: false, filled: cells.length, cells, ...over }) as unknown as BoardView;
let renderer: ReactTestRenderer;
const open = async () => { await act(async () => { renderer = create(<RunScreen />); }); };
const flat = (v: unknown): string => (Array.isArray(v) ? v.map(flat).join('') : typeof v === 'string' || typeof v === 'number' ? String(v)
  : v && typeof v === 'object' && 'props' in v ? flat((v as { props: { children: unknown } }).props.children) : '');
const texts = () => renderer.root.findAllByType(Text).map((n) => flat(n.props.children));
const press = async (label: string, last = false) => {
  const found = renderer.root.findAllByType(Text).filter((n) => flat(n.props.children) === label);
  let node = found[last ? found.length - 1 : 0].parent!;
  while (typeof node.props.onPress !== 'function') node = node.parent!;
  await act(async () => { node.props.onPress(); });
};
const selected = () => renderer.root.findAll((n) => typeof n.type === 'string' && n.props.accessibilityState?.selected === true).map((n) => flat(n.findByType(Text).props.children));
const toast = () => renderer.root.findByType(BottomToast).props.toast;

beforeEach(() => {
  jest.clearAllMocks(); mockParams = { id: 'b1', slot: '1', cell: '10' };
  mockApi.getBoard.mockResolvedValue(board([cell(1), cell(2, { mine: true, name: '서연' })]));
  mockApi.seeCheers.mockResolvedValue(board([cell(1), cell(2, { mine: true, name: '서연', cheers: [cheer('민준'), cheer('하늘', 'WELL_DONE')] })]));
  for (const f of [mockApi.putCheer, mockApi.dropCheer, mockApi.hideCell, mockApi.reportCell, mockApi.removeCell]) f.mockReset().mockResolvedValue(undefined);
});
afterEach(async () => { await act(async () => renderer?.unmount()); });

it('친구 러닝에서 응원을 누르면 바로 보이고, 바꾸고, 같은 것을 다시 누르면 취소된다', async () => {
  let done = () => {};
  mockApi.putCheer.mockImplementationOnce(() => new Promise<void>((r) => { done = r; }));
  await open();
  await press('멋져요');
  // 서버가 답하기 전이다
  expect(selected()).toEqual(['멋져요']);
  expect(texts()).toContain('나  멋져요');
  await act(async () => { done(); });
  await press('같이 뛰어요');
  expect(selected()).toEqual(['같이 뛰어요']);
  expect(texts()).not.toContain('나  멋져요');
  await press('같이 뛰어요', true);
  expect(selected()).toEqual([]);
  expect(mockApi.putCheer.mock.calls.map((c) => c[2])).toEqual(['COOL', 'TOGETHER']);
  expect(mockApi.dropCheer).toHaveBeenCalledWith('b1', expect.objectContaining({ slot: 1, key: '10' }));
  // 뒤로 가면 모인 화면이 이 모습을 먼저 보인다
  expect(mockSave).toHaveBeenLastCalledWith(expect.objectContaining({ cells: expect.arrayContaining([expect.objectContaining({ slot: 1, cheers: [] })]) }));
});

it('보내지 못하면 전의 모습으로 되돌리고 알린다', async () => {
  await open();
  await press('멋져요');
  mockApi.putCheer.mockRejectedValueOnce(new DrawingError('NETWORK', 0));
  await press('잘 뛰었어요');
  expect(selected()).toEqual(['멋져요']);
  expect(toast()).toMatchObject({ title: '응원을 보내지 못했어요', icon: 'alert' });
});

it('처음 누른 것이 실패하면 아무것도 안 누른 모습으로 돌아간다', async () => {
  await open();
  mockApi.putCheer.mockRejectedValueOnce(new DrawingError('NETWORK', 0));
  await press('멋져요');
  expect(selected()).toEqual([]);
});

it('보는 사이 친구가 내리고 다른 친구가 올렸으면 그 친구에게 응원하지 않는다', async () => {
  await open();
  mockApi.putCheer.mockRejectedValueOnce(new DrawingError('NO_CELL', 404));
  mockApi.getBoard.mockResolvedValue(board([cell(1, { key: '99', name: '서연' })]));
  await press('멋져요');
  expect(texts()).toContain('지금은 볼 수 없는 러닝이에요');
  expect(texts()).not.toContain('응원을 보내지 못했어요');
  expect(mockSave).toHaveBeenLastCalledWith(expect.objectContaining({ cells: [expect.objectContaining({ key: '99', cheers: [] })] }));
});

it('응원은 셋까지 보이고 누르면 모두 펼친다', async () => {
  mockApi.getBoard.mockResolvedValue(board([cell(1, { cheers: ['가람', '나래', '다온', '라희', '마루'].map((n) => cheer(n)) })]));
  await open();
  expect(texts()).toEqual(expect.arrayContaining(['외 2명', '다온  멋져요', '나래  멋져요', '가람  멋져요']));
  expect(texts()).not.toContain('라희  멋져요');
  await press('외 2명');
  expect(texts()).toEqual(expect.arrayContaining(['마루  멋져요', '라희  멋져요']));
  expect(texts()).not.toContain('외 2명');
});

it('숨기면 모인 화면으로 돌아가고, 그 사람을 숨겼다고 알린다', async () => {
  const heard = jest.fn();
  const stop = onBoardChange(heard);
  await open();
  await press('⋯'); await press('이 친구의 러닝 숨기기');
  expect(mockApi.hideCell).toHaveBeenCalledWith('b1', expect.objectContaining({ slot: 1, key: '10' }));
  expect(mockRouter.back).toHaveBeenCalledTimes(1);
  expect(heard).toHaveBeenCalledWith({ id: 'b1', type: 'hidden', slot: 1, key: '10', name: '민준' });
  stop();
});

it('신고는 사유를 고르면 접수된다', async () => {
  await open();
  await press('⋯'); await press('신고하기');
  expect(texts()).toContain('신고 사유');
  await press('괴롭힘이나 혐오');
  expect(mockApi.reportCell).toHaveBeenCalledWith('b1', expect.objectContaining({ slot: 1, key: '10' }), 'HARASSMENT');
  expect(toast()).toMatchObject({ title: '신고 접수', message: '운영팀이 확인할게요' });
});

describe('내 러닝', () => {
  beforeEach(() => { mockParams = { id: 'b1', slot: 'me' }; });

  it('열면 받은 응원을 본 것으로 하고 보관함에 알린다. 내 러닝에는 응원을 보낼 수 없다', async () => {
    const heard = jest.fn();
    const stop = onBoardChange(heard);
    await open();
    expect(mockApi.seeCheers).toHaveBeenCalledWith('b1');
    expect(heard).toHaveBeenCalledWith({ id: 'b1', type: 'cheersSeen' });
    expect(texts()).toEqual(expect.arrayContaining(['민준  멋져요', '하늘  잘 뛰었어요', '다시 꾸미기']));
    expect(texts()).not.toContain('같이 뛰어요');
    await press('다시 꾸미기');
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/drawing/pick', params: { id: 'b1' } });
    stop();
  });

  it('내리면 칸을 지우고 모인 화면으로 돌아간다', async () => {
    await open();
    await press('⋯'); await press('내리기');
    expect(texts()).toEqual(expect.arrayContaining(['내 러닝을 내릴까요?', '올린 사진도 함께 지워지고,\n러닝 기록은 그대로 남아요.', '그대로 둘게요']));
    mockApi.removeCell.mockRejectedValueOnce(new DrawingError('NETWORK', 0));
    await press('내리기', true);
    expect(mockRouter.back).not.toHaveBeenCalled();
    await press('내리기', true);
    expect(mockApi.removeCell).toHaveBeenCalledWith('b1', 2);
    expect(mockSave).toHaveBeenLastCalledWith(expect.objectContaining({ filled: 1 }));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it('끝난 뒤에는 다시 꾸밀 수 없고, 내리면 다시 올릴 수 없다고 알린다', async () => {
    mockApi.seeCheers.mockResolvedValue(board([cell(2, { mine: true })], { closed: true }));
    await open();
    expect(texts()).not.toContain('다시 꾸미기');
    await press('⋯'); await press('내리기');
    expect(texts()).toContain('올린 사진도 함께 지워지고,\n러닝 기록은 그대로 남아요.\n내리면 다시 올릴 수 없어요.');
  });
});
