import { act } from 'react';
import { create, type ReactTestRenderer } from 'react-test-renderer';
import { Alert, Linking, ScrollView, Text, View } from 'react-native';

import SaveScreen from '../app/drawing/result';
import type { BoardView, CellView } from './drawing';

// FRD: docs/specs/frd/group-drawing.md §9 저장하고 공유하기 화면
jest.mock('expo-router', () => ({ router: { back: jest.fn() }, useLocalSearchParams: () => ({ id: 'b1' }), useFocusEffect: jest.fn() }));
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-symbols', () => ({ SymbolView: () => null }));
jest.mock('@/components/board-poster', () => ({ BoardPoster: () => null, posterHeight: (w: number) => w * 16 / 9 }));
jest.mock('@/components/toast', () => ({ BottomToast: () => null }));
jest.mock('@/components/instagram-missing-sheet', () => ({ InstagramMissingSheet: () => null }));
let mockBoard: unknown = null;
jest.mock('@/hooks/use-board', () => ({ useBoard: () => ({ board: mockBoard, token: 'tok', error: null, reload: jest.fn() }) }));
const mockMe = jest.fn();
jest.mock('@/lib/account', () => ({ apiBase: 'http://x', fetchMe: () => mockMe(), getSavedToken: async () => 'tok', request: jest.fn() }));
const mockVideo = jest.fn(), mockPhoto = jest.fn();
jest.mock('./drawing-export', () => ({
  ...jest.requireActual<typeof import('./drawing-export')>('./drawing-export'),
  renderBoardVideo: (...a: unknown[]) => mockVideo(...a), renderBoardPhoto: (...a: unknown[]) => mockPhoto(...a),
}));
jest.mock('expo-asset', () => ({ Asset: {} }));
jest.mock('expo-file-system/legacy', () => ({}));
const mockCancel = jest.fn();
jest.mock('../../modules/route-renderer/src/RouteRendererModule', () => ({ __esModule: true, default: { cancelRender: () => mockCancel() } }));
const mockStory = jest.fn(), mockImageStory = jest.fn();
jest.mock('../../modules/instagram-story-share/src/InstagramStoryShareModule', () => ({
  __esModule: true, default: { shareToStory: (p: string) => mockStory(p), shareImageToStory: (p: string) => mockImageStory(p) },
}));
const mockAsk = jest.fn(), mockSave = jest.fn();
jest.mock('@/hooks/use-save-to-photos', () => ({
  ...jest.requireActual<typeof import('../hooks/use-save-to-photos')>('../hooks/use-save-to-photos'),
  loadPhotoLibrary: async () => ({ requestPermissionsAsync: () => mockAsk(), saveToLibraryAsync: (p: string) => mockSave(p) }),
}));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { BoardPoster } = jest.requireMock('@/components/board-poster');
const { BottomToast } = jest.requireMock('@/components/toast');
const { InstagramMissingSheet } = jest.requireMock('@/components/instagram-missing-sheet');

const cell = (slot: number, over: Partial<CellView> = {}) => ({ slot, mine: false, hidden: false, name: `친구${slot}`, record: { startedAt: slot, points: [] }, ...over }) as unknown as CellView;
const board = (over: Partial<BoardView> = {}): BoardView => ({
  id: 'b1', layout: 'ROWS_4', name: '한강 러너들', weekStart: '', startDate: '2026-12-20', endDate: '2026-12-26', closesAt: '', closed: false,
  members: 3, slots: 3, cells: [cell(1, { mine: true }), cell(2)], waiting: [{ key: '9', name: '유진' }], myKey: '7', nextBoardId: null, filled: 2, ...over,
});

let renderer: ReactTestRenderer;
const open = async (b: BoardView) => {
  mockBoard = b;
  await act(async () => { renderer = create(<SaveScreen />); });
  const area = renderer.root.findAllByType(View).find((n) => n.props.onLayout && !JSON.stringify(n.props.style).includes('paddingTop'))!;
  await act(async () => { area.props.onLayout({ nativeEvent: { layout: { width: 358, height: 700 } } }); });
};
const posters = () => renderer.root.findAllByType(BoardPoster).map((n) => n.props);
const byLabel = (label: string) => renderer.root.findAll((n) => n.props.accessibilityLabel === label && typeof n.props.onPress === 'function')[0];
const byText = (label: string) => {
  let node = renderer.root.findAllByType(Text).find((n) => [n.props.children].flat().join('') === label)!.parent!;
  while (typeof node.props.onPress !== 'function') node = node.parent!;
  return node;
};
/** 권한 확인, 만들기, 저장이 차례로 이어진다. 다 끝날 때까지 기다린다 */
const settle = async () => { for (let i = 0; i < 5; i++) await new Promise((done) => setImmediate(done)); };
const press = async (node: { props: { onPress?: () => void } }) => { await act(async () => { node.props.onPress!(); await settle(); }); };
const toast = () => renderer.root.findByType(BottomToast).props.toast;
const texts = () => renderer.root.findAllByType(Text).map((n) => [n.props.children].flat().join(''));

beforeEach(() => {
  jest.clearAllMocks();
  mockVideo.mockResolvedValue('file:///v.mp4'); mockPhoto.mockResolvedValue('file:///p.jpg');
  mockAsk.mockResolvedValue({ status: 'granted' }); mockSave.mockResolvedValue(undefined); mockMe.mockResolvedValue({ nickname: '서연' });
  jest.spyOn(Linking, 'canOpenURL').mockResolvedValue(true);
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(async () => { await act(async () => renderer.unmount()); jest.restoreAllMocks(); });

it('영상과 꽉 채운 것에서 시작하고, 점이나 넘기기로 빈 자리까지 담은 것을 고른다', async () => {
  await open(board());
  expect(posters().map((p) => [p.tiles.length, p.playing])).toEqual([[2, true], [3, false]]);
  const dots = () => byLabel('빈 자리까지 담기');
  expect(dots().props.accessibilityState).toEqual({ checked: false, disabled: false });
  await press(dots());
  expect(posters().map((p) => p.playing)).toEqual([false, true]);
  expect(dots().props.accessibilityState.checked).toBe(true);
  await press(byLabel('영상 저장'));
  expect(mockVideo.mock.calls[0][0].tiles).toHaveLength(3);
  await act(async () => { renderer.root.findByType(ScrollView).props.onScroll({ nativeEvent: { contentOffset: { x: 0 } } }); });
  expect(dots().props.accessibilityState.checked).toBe(false);
});

it('빈 자리가 없으면 점도 넘길 것도 없다', async () => {
  await open(board({ waiting: [] }));
  expect(posters()).toHaveLength(1);
  expect(byLabel('빈 자리까지 담기')).toBeUndefined();
  expect(renderer.root.findByType(ScrollView).props.scrollEnabled).toBe(false);
});

it('끝날 때까지 안 올렸으면 내 자리도 닉네임으로 맨 아래에 둔다. 닉네임을 모르면 뺀다', async () => {
  const mine = board({ closed: true, cells: [cell(1), cell(2)] });
  await open(mine);
  expect(posters()[1].tiles.map((t: { seat?: { name: string } }) => t.seat?.name)).toEqual([undefined, undefined, '유진', '서연']);
  await act(async () => renderer.unmount());
  mockMe.mockRejectedValue(new Error('offline'));
  await open(mine);
  expect(posters()[1].tiles).toHaveLength(3);
});

it('저장하면 토스트로 알리고, 같은 것은 다시 만들지 않는다', async () => {
  await open(board());
  await press(byLabel('영상 저장'));
  expect(mockSave).toHaveBeenLastCalledWith('file:///v.mp4');
  expect(toast()).toMatchObject({ title: '영상을 저장했어요', thumbnail: 'file:///p.jpg', icon: 'check' });
  await press(byText('인스타그램 스토리에 올리기'));
  expect(mockStory).toHaveBeenCalledWith('file:///v.mp4');
  expect(mockVideo).toHaveBeenCalledTimes(1);
  await press(renderer.root.findAll((n) => n.props.accessibilityRole === 'radio' && typeof n.props.onPress === 'function')[1]);
  expect(posters().every((p) => !p.playing)).toBe(true);
  await press(byLabel('사진 저장'));
  expect(mockSave).toHaveBeenLastCalledWith('file:///p.jpg');
  expect(toast().title).toBe('사진을 저장했어요');
  await press(byText('인스타그램 스토리에 올리기'));
  expect(mockImageStory).toHaveBeenCalledWith('file:///p.jpg');
  expect(mockPhoto).toHaveBeenCalledTimes(1);
});

it('권한이 없으면 만들지 않고 설정을 권한다', async () => {
  mockAsk.mockResolvedValue({ status: 'denied' });
  await open(board());
  await press(byLabel('영상 저장'));
  expect(mockVideo).not.toHaveBeenCalled();
  expect(toast()).toMatchObject({ title: '사진 앱 권한이 필요해요', actionLabel: '설정 열기' });
});

it('실패하면 다시 시도할 수 있다', async () => {
  mockVideo.mockRejectedValueOnce(new Error('offline'));
  await open(board());
  await press(byLabel('영상 저장'));
  expect(toast()).toMatchObject({ title: '저장하지 못했어요', actionLabel: '다시 시도' });
  await act(async () => { toast().onAction(); await settle(); });
  expect(toast().title).toBe('영상을 저장했어요');
});

it('인스타그램이 없으면 만들지 않고 저장을 권한다', async () => {
  jest.spyOn(Linking, 'canOpenURL').mockResolvedValue(false);
  await open(board());
  await press(byText('인스타그램 스토리에 올리기'));
  expect(mockVideo).not.toHaveBeenCalled();
  const sheet = renderer.root.findByType(InstagramMissingSheet).props;
  expect(sheet).toMatchObject({ visible: true, primaryLabel: '영상 저장' });
  await act(async () => { sheet.onPrimary(); await settle(); });
  expect(mockSave).toHaveBeenCalledWith('file:///v.mp4');
});

it('만드는 동안 몇 %인지 보이고 전환을 잠그며, 나가면 멈추고 알리지 않는다', async () => {
  let progress: (p: number) => void = () => {}, fail: (e: Error) => void = () => {};
  mockVideo.mockImplementation((_, onProgress) => { progress = onProgress; return new Promise((_ok, no) => { fail = no; }); });
  await open(board());
  await press(byText('인스타그램 스토리에 올리기'));
  await act(async () => { progress(0.42); });
  expect(texts()).toContain('영상 만드는 중 42%');
  expect(posters().every((p) => !p.playing)).toBe(true);
  expect(renderer.root.findByType(ScrollView).props.scrollEnabled).toBe(false);
  await press(renderer.root.findAll((n) => n.props.accessibilityRole === 'radio' && typeof n.props.onPress === 'function')[1]);
  expect(texts()).toContain('영상 만드는 중 42%');
  expect(byLabel('영상 저장').props.disabled).toBe(true);
  await act(async () => renderer.unmount());
  expect(mockCancel).toHaveBeenCalledTimes(1);
  await act(async () => { fail(new Error('cancelled')); });
  expect(Alert.alert).not.toHaveBeenCalled();
  await open(board());
});
