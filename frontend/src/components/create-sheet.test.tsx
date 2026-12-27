import { act } from 'react';
import { create, type ReactTestRenderer } from 'react-test-renderer';
import { Text } from 'react-native';

import { CreateSheet } from './create-sheet';

// FRD: group-drawing §2 만들기, §8 같은 친구들과 한 번 더
jest.mock('expo-clipboard', () => ({ setStringAsync: async () => true }));
let mockToday = '2026-12-26';
jest.mock('@/hooks/use-on-show', () => ({ useToday: () => mockToday }));
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('./sheet', () => ({ BottomSheet: ({ children }: { children: unknown }) => children, BigButton: () => null }));
jest.mock('./period-calendar', () => ({ PeriodCalendar: () => null, CALENDAR_WIDTH: 300 }));
jest.mock('@/lib/invite-share', () => ({ shareInvite: jest.fn(async () => {}) }));
const mockApi = { createBoard: jest.fn(), startAgain: jest.fn() };
jest.mock('@/lib/drawing', () => ({
  SLOW_AFTER_MS: 3000, errorText: () => '연결이 늦어지고 있어요',
  createBoard: (...a: unknown[]) => mockApi.createBoard(...a), startAgain: (...a: unknown[]) => mockApi.startAgain(...a),
}));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { BottomSheet, BigButton } = jest.requireMock('./sheet');
let renderer: ReactTestRenderer;
const onClose = jest.fn(), onCreated = jest.fn();
const open = (again?: { id: string; name: string | null; friends: string[] }) =>
  act(async () => { renderer = create(<CreateSheet visible onClose={onClose} onCreated={onCreated} again={again} />); });
const press = (title: string) => act(async () => { renderer.root.findAllByType(BigButton).find((b) => b.props.title === title)!.props.onPress(); });
const tapOutside = () => act(async () => { renderer.root.findByType(BottomSheet).props.onClose(); });
const texts = () => renderer.root.findAllByType(Text).map((n) => [n.props.children].flat().join(''));

beforeEach(() => { mockToday = '2026-12-26'; jest.clearAllMocks(); jest.useFakeTimers(); });
afterEach(async () => { await act(async () => renderer.unmount()); jest.useRealTimers(); });

it('만드는 중에는 창 밖을 눌러도 닫히지 않고, 오래 걸리면 기다려 달라고 알린다', async () => {
  let answer = (_b: unknown) => {};
  mockApi.createBoard.mockImplementation(() => new Promise((r) => { answer = r; }));
  await open();
  await press('링크 복사');
  await tapOutside();
  expect(onClose).not.toHaveBeenCalled();
  expect(texts()).not.toContain('잠시만 기다려 주세요');
  await act(async () => { jest.advanceTimersByTime(3000); });
  expect(texts()).toContain('잠시만 기다려 주세요');
  const made = { id: 'n', name: null, startDate: '2026-12-20', endDate: '2026-12-26' };
  await act(async () => { answer(made); });
  expect(onCreated).toHaveBeenCalledWith(made, 'copied');
  expect(mockApi.createBoard).toHaveBeenCalledTimes(1);
});

it('열어 둔 채 날이 바뀌면 새 주로 만든다', async () => {
  mockApi.createBoard.mockResolvedValue({ id: 'n', name: null, startDate: '2026-12-27', endDate: '2027-01-02' });
  await open();
  expect(texts()).toEqual(expect.arrayContaining(['12월 20일', '12월 26일']));
  mockToday = '2026-12-27';
  await act(async () => { renderer.update(<CreateSheet visible onClose={onClose} onCreated={onCreated} />); });
  expect(texts()).toEqual(expect.arrayContaining(['12월 27일', '1월 2일']));
  await press('카카오톡으로 초대');
  expect(mockApi.createBoard).toHaveBeenCalledWith({ name: '', startDate: '2026-12-27', endDate: '2027-01-02' });
});

it('실패하면 이유를 보이고 다시 닫을 수 있다', async () => {
  mockApi.createBoard.mockRejectedValue(new Error('끊김'));
  await open();
  await press('내 러닝부터 올릴게요');
  expect(texts()).toContain('연결이 늦어지고 있어요');
  await tapOutside();
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('한 번 더는 이어받은 이름과 친구로 시작한다', async () => {
  mockApi.startAgain.mockResolvedValue({ board: { id: 'n' }, created: false });
  await open({ id: 'b', name: '한강 러너들', friends: ['하늘', '유진'] });
  expect(texts()).toEqual(expect.arrayContaining(['한 번 더 함께할까요?', '한강 러너들 ›']));
  await press('시작할게요');
  expect(mockApi.startAgain).toHaveBeenCalledWith('b', expect.objectContaining({ name: '한강 러너들' }));
  expect(onCreated).toHaveBeenCalledWith({ id: 'n' }, 'already');
});
