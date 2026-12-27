import { act } from 'react';
import { create, type ReactTestRenderer } from 'react-test-renderer';
import { Text } from 'react-native';

import PickScreen from '../app/drawing/pick';

// FRD: group-drawing §5 칸 채우기, §7 다시 꾸미기
const mockRouter = { dismissTo: jest.fn(), push: jest.fn() };
let mockParams: { id: string; run?: string } = { id: 'b1' };
jest.mock('expo-router', () => ({ get router() { return mockRouter; }, useLocalSearchParams: () => mockParams, Stack: { Screen: () => null }, useFocusEffect: jest.fn(), useIsFocused: () => true }));
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
const mockPick = jest.fn();
jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: () => mockPick() }));
const mockResize = jest.fn();
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: { manipulate: () => ({ resize: mockResize, renderAsync: async () => ({ saveAsync: async () => ({ uri: 'file:///small.jpg' }) }) }) },
}));
jest.mock('@/components/screen-header', () => ({ ScreenHeader: () => null }));
jest.mock('@/components/cell-editor', () => ({ CellEditor: () => null }));
jest.mock('@/components/cell-options', () => ({ FIRST_BACKGROUND: 'default-6', RunRow: () => null, BackgroundRow: () => null, PresetRow: () => null, StatRow: () => null }));
jest.mock('@/components/no-runs', () => ({ NoRuns: () => null }));
jest.mock('@/lib/quail-discovery', () => ({ quailUnlocked: async () => false }));
jest.mock('@/lib/account', () => ({ apiBase: 'https://api', getSavedToken: async () => 'tok', fetchMe: async () => ({ nickname: '서연' }), request: jest.fn() }));
const mockSave = jest.fn(async (_board: unknown) => {});
jest.mock('@/lib/drawing-cache', () => ({ saveCachedBoard: (b: unknown) => mockSave(b) }));
const mockUpload = jest.fn();
jest.mock('@/lib/cell-upload', () => ({ uploadCell: (a: unknown) => mockUpload(a) }));
let mockState: { board: unknown; runs: unknown[] };
const mockPoints = [{ latitude: 0, longitude: 0 }, { latitude: 0.01, longitude: 0 }];
jest.mock('@/hooks/use-upload-runs', () => ({
  useUploadRuns: () => ({ ...mockState, error: '', reload: jest.fn() }),
  useRunShape: () => ({ points: mockPoints, failed: false, retry: jest.fn() }),
}));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { DrawingError } = jest.requireActual<typeof import('./drawing')>('./drawing');
const { CellEditor } = jest.requireMock('@/components/cell-editor');
const { RunRow, BackgroundRow, PresetRow } = jest.requireMock('@/components/cell-options');
const { NoRuns } = jest.requireMock('@/components/no-runs');
const run = (key: string, startedAt: number) => ({ key, date: '2026-12-25T01:00:00Z', startedAt, distanceMeters: 5000, durationSeconds: 1800, points: null });
const mine = {
  slot: 2, mine: true, hidden: false, name: '서연이', background: 'photo', cropX: 0.5, cropY: 0.7, caption: '비 온 뒤', routeScale: 1, showTime: false, showPace: true,
  routeStyle: 'neon', photoUrl: '/boards/b1/cells/2/photo?v=1', record: { startedAt: 20, distanceMeters: 3000, durationSeconds: 900, points: mockPoints },
};
const board = (cells: unknown[] = []) => ({ id: 'b1', startDate: '2026-12-20', endDate: '2026-12-26', cells });
const now = jest.spyOn(Date, 'now');
let renderer: ReactTestRenderer;
const open = async () => { await act(async () => { renderer = create(<PickScreen />); }); };
const props = (type: unknown) => renderer.root.findByType(type as never).props;
const texts = () => renderer.root.findAllByType(Text).map((n) => [n.props.children].flat().join(''));
const press = async (label: string) => {
  let node = renderer.root.findAllByType(Text).find((n) => [n.props.children].flat().join('') === label)!.parent!;
  while (typeof node.props.onPress !== 'function') node = node.parent!;
  await act(async () => { node.props.onPress(); });
};

beforeEach(() => {
  jest.clearAllMocks(); mockParams = { id: 'b1' };
  now.mockReturnValue(Date.parse('2026-12-26T03:00:00Z'));
  mockState = { board: board(), runs: [run('a', 30), run('b', 20)] };
  mockUpload.mockResolvedValue({ id: 'b1', done: true });
  mockPick.mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///big.heic', width: 4000, height: 3000 }] });
});
afterEach(async () => { await act(async () => renderer?.unmount()); });

it('닉네임과 가장 최근 러닝으로 바로 올릴 수 있고, 올리면 모인 화면으로 간다', async () => {
  await open();
  expect(props(CellEditor)).toMatchObject({ name: '서연', caption: '', preset: 'default-drawing', background: 'default-6' });
  await press('올리기');
  const { body, photo } = mockUpload.mock.calls[0][0];
  expect(photo).toBeNull();
  expect(body).toMatchObject({ name: '서연', background: 'default-6', routeStyle: 'default-drawing', record: { startedAt: 30, points: mockPoints } });
  expect(body).not.toHaveProperty('cropX');
  expect(mockSave).toHaveBeenCalledWith({ id: 'b1', done: true });
  expect(mockRouter.dismissTo).toHaveBeenCalledWith({ pathname: '/drawing/[id]', params: { id: 'b1', uploaded: '1' } });
});

it('러닝 기록에서 넘어오면 그 러닝을 고른 채로 연다', async () => {
  mockParams = { id: 'b1', run: 'b' };
  await open();
  expect(props(RunRow).selected).toBe('b');
});

it('다시 꾸미기는 올려 둔 것을 모두 채우고, 사진을 바꾸지 않으면 다시 올리지 않는다', async () => {
  mockState = { board: board([mine]), runs: [run('a', 30), run('b', 20)] };
  await open();
  expect(props(RunRow).selected).toBe('b');
  expect(props(CellEditor)).toMatchObject({
    name: '서연이', caption: '비 온 뒤', preset: 'light-runner', routeScale: 1, showTime: false, showPace: true, crop: { x: 0.5, y: 0.7 },
    photo: { uri: 'https://api/boards/b1/cells/2/photo?v=1', headers: { Authorization: 'Bearer tok' } },
  });
  await press('올리기');
  expect(mockUpload.mock.calls[0][0]).toMatchObject({ photo: null, body: { background: 'photo', cropX: 0.5, cropY: 0.7 } });
});

it('사진은 1600px로 줄여 올리고, 다른 배경을 봐도 고른 사진을 기억한다', async () => {
  await open();
  await act(async () => { props(BackgroundRow).onPhoto(); });
  expect(mockResize).toHaveBeenCalledWith({ width: 1600 });
  expect(texts()).toContain('사진은 Runary 서버에 저장되고 함께하는 친구에게 보여요');
  await act(async () => { props(BackgroundRow).onSelect('default-2'); });
  await act(async () => { props(BackgroundRow).onPhoto(); });
  expect(mockPick).toHaveBeenCalledTimes(1);
  await press('올리기');
  expect(mockUpload.mock.calls[0][0]).toMatchObject({ photo: 'file:///small.jpg', body: { background: 'photo', cropX: 0.5, cropY: 0.5 } });
});

it('연결이 끊기면 꾸민 것을 둔 채 다시 올리게 하고, 서버가 거절한 것은 이유만 알린다', async () => {
  await open();
  await act(async () => { props(PresetRow).onSelect('trace'); });
  mockUpload.mockRejectedValueOnce(new DrawingError('NETWORK', 0));
  await press('올리기');
  expect(texts()).toEqual(expect.arrayContaining(['올리지 못했어요', '연결을 확인해 주세요. 꾸민 것은 그대로 있어요.']));
  mockUpload.mockRejectedValueOnce(new DrawingError('BOARD_CLOSED', 409));
  await press('다시 올리기');
  expect(mockUpload.mock.calls[1][0].body.routeStyle).toBe('trace');
  expect(texts()).toContain('올리지 못했어요');
  expect(texts()).not.toContain('다시 올리기');
  expect(mockRouter.dismissTo).not.toHaveBeenCalled();
});

it('올리는 동안 얼마나 올렸는지 보이고, 취소하면 알림 없이 꾸미던 화면으로 돌아온다', async () => {
  let fail = (_e: Error) => {};
  mockUpload.mockImplementationOnce(() => new Promise((_, reject) => { fail = reject; }));
  await open();
  await press('올리기');
  expect(texts()).toEqual(expect.arrayContaining(['올리는 중', '다 올릴 때까지 닫지 말아 주세요']));
  await act(async () => { mockUpload.mock.calls[0][0].onProgress(0.624); });
  expect(texts()).toContain('올리는 중 62%');
  // 다 보냈어도 서버가 답하기 전에는 끝난 것으로 보이지 않는다
  await act(async () => { mockUpload.mock.calls[0][0].onProgress(1); });
  expect(texts()).toContain('올리는 중 99%');
  await press('올리기 취소');
  expect(mockUpload.mock.calls[0][0].signal.aborted).toBe(true);
  await act(async () => { fail(new DrawingError('CANCELLED', 0)); });
  expect(texts()).toContain('올리기');
  expect(texts()).not.toContain('올리지 못했어요');
});

it('칸을 바꾸기 시작하면 취소할 수 없다', async () => {
  mockUpload.mockImplementationOnce(() => new Promise(() => {}));
  await open();
  await press('올리기');
  const cancel = () => renderer.root.findAll((n) => n.props.title === '올리기 취소')[0].props.disabled;
  expect(cancel()).toBeFalsy();
  // 사진을 올린 비율은 다 보낸 뒤에 늦게 오기도 한다
  await act(async () => { mockUpload.mock.calls[0][0].onSaving(); mockUpload.mock.calls[0][0].onProgress(1); });
  expect(cancel()).toBe(true);
});

it('꾸미는 사이 새 러닝이 들어와도 고른 러닝이 바뀌지 않는다', async () => {
  await open();
  expect(props(RunRow).selected).toBe('a');
  mockState = { ...mockState, runs: [run('c', 40), ...mockState.runs] };
  await act(async () => { renderer.update(<PickScreen />); });
  expect(props(RunRow).selected).toBe('a');
});

it('올려 둔 사진이 없어졌으면 이유를 알리고 사진을 다시 고르게 한다', async () => {
  mockState = { board: board([mine]), runs: [run('b', 20)] };
  await open();
  mockUpload.mockRejectedValueOnce(new DrawingError('PHOTO_GONE', 400));
  await press('올리기');
  expect(texts()).toContain('전에 올린 사진이 없어요. 사진을 다시 골라 주세요');
  expect(props(BackgroundRow).photo).toBeNull();
});

it('꾸미는 사이 자정이 지나 끝났으면 수정 가능하다고 하지 않는다', async () => {
  now.mockReturnValue(Date.parse('2026-12-26T14:59:00Z'));
  await open();
  expect(texts()).toContain('오늘 밤 12시까지 수정 가능');
  await act(async () => renderer.unmount());
  now.mockReturnValue(Date.parse('2026-12-26T15:01:00Z'));
  await open();
  expect(texts()).toContain('끝난 러너리즈라 더 올릴 수 없어요');
});

it('이름을 비우면 올리지 않고 알린다', async () => {
  await open();
  await act(async () => { props(CellEditor).onName('  '); });
  await press('올리기');
  expect(mockUpload).not.toHaveBeenCalled();
  expect(texts()).toContain('이름을 적어 주세요');
});

it('올릴 러닝이 없으면 달리러 가는 화면을 보인다', async () => {
  mockState = { board: board(), runs: [] };
  await open();
  expect(props(NoRuns).endDate).toBe('2026-12-26');
});
