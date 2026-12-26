import { act } from 'react';
import { create, type ReactTestRenderer } from 'react-test-renderer';
import { Alert, Text } from 'react-native';
import ResultDetailScreen from '../app/result/[id]';
import { getResult, type SavedResult } from './results-store';
import * as FileSystem from 'expo-file-system/legacy';
import { router } from 'expo-router';
import { persistDefaultBackground } from './background-storage';

let mockID = 'first';
jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn() }, useLocalSearchParams: () => ({ id: mockID }),
  useFocusEffect: (callback: () => void | (() => void)) => {
    const React = jest.requireActual<typeof import('react')>('react');
    React.useEffect(callback, [callback]);
  },
}));
jest.mock('expo-symbols', () => ({ SymbolView: () => null }));
jest.mock('expo-file-system/legacy', () => ({ getInfoAsync: jest.fn() }));
jest.mock('./background-storage', () => ({ persistDefaultBackground: jest.fn() }));
const mockHeader = jest.fn((_props: { right?: { props: { onPress: () => void } } }) => null);
jest.mock('@/components/screen-header', () => ({ ScreenHeader: (props: { right?: { props: { onPress: () => void } } }) => mockHeader(props) }));
jest.mock('@/components/internal-run-entry', () => ({ openAppPermissions: jest.fn() }));
jest.mock('@/hooks/use-still-image', () => ({ useStillImage: () => jest.fn() }));
jest.mock('@/components/instagram-missing-sheet', () => ({ InstagramMissingSheet: () => null }));
jest.mock('@/components/route-thumbnail', () => ({ RouteThumbnail: () => null }));
jest.mock('@/components/result-video-preview', () => ({ ResultVideoPreview: () => null }));
const mockLoadDraft = jest.fn();
jest.mock('@/state/creation-flow', () => ({ useCreationFlow: () => ({ loadDraft: mockLoadDraft }) }));
jest.mock('@/hooks/use-instagram-share', () => ({ useInstagramShare: () => ({ sharing: false, share: jest.fn() }) }));
jest.mock('@/hooks/use-save-to-photos', () => ({ useSaveToPhotos: () => ({ saving: false, notice: null, dismissNotice: jest.fn(), saveToPhotos: jest.fn() }) }));
jest.mock('./results-store', () => ({ getResult: jest.fn(), deleteResult: jest.fn() }));
const mockRequestDelete = jest.fn();
jest.mock('@/lib/pending-delete', () => ({ requestDelete: (...a: unknown[]) => mockRequestDelete(...a) }));
const mockGoHome = jest.fn();
jest.mock('@/lib/navigation', () => ({ goHome: () => mockGoHome() }));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let renderer: ReactTestRenderer;
const result = (id: string): SavedResult => ({ id, distanceMeters: 5000, runDate: '2026-10-19', outputPath: `file:///${id}.mp4`, backgroundImagePath: '',
  run: { id, date: '2026-10-19', distanceMeters: 5000, durationSeconds: 1800, averagePaceSecPerKm: 360, hasRoute: true },
  track: { coordinates: [] }, preset: 'default-drawing', transform: { x: 0, y: 0, scale: 1, rotationDeg: 0 }, smoothOptions: { smooth: 0, corner: 0 },
  stampConfig: { mode: 'always', layout: 'row', enabled: { distance: true, time: true, pace: true, heartRate: true, date: true, place: true }, caption: '', placeName: '', position: { x: 0, y: 0 } }, createdAt: '2026-10-19' });
const text = () => renderer.root.findAllByType(Text).map(node => node.props.children).flat().join(' ');
beforeEach(() => { jest.clearAllMocks(); mockID = 'first'; });
afterEach(async () => { await act(async () => renderer?.unmount()); });

it('조회 실패에는 재시도를 제공하고 보관 결과물을 다시 불러온다', async () => {
  jest.mocked(getResult).mockRejectedValueOnce(new Error('storage unavailable')).mockResolvedValueOnce(result('first'));
  await act(async () => { renderer = create(<ResultDetailScreen />); });
  expect(text()).toContain('결과물을 불러오지 못했어요');
  const retry = renderer.root.findAll(node => node.props.title === '다시 불러오기' && typeof node.props.onPress === 'function')[0];
  await act(async () => { retry.props.onPress(); });
  expect(getResult).toHaveBeenCalledTimes(2);
  expect(text()).toContain('인스타그램 스토리로 공유');
  expect(text()).not.toContain('결과물을 불러오지 못했어요');
});

it('다른 결과물로 이동하면 이전 조회의 늦은 완료를 무시한다', async () => {
  let finish!: (result: SavedResult) => void;
  jest.mocked(getResult).mockReturnValueOnce(new Promise(resolve => { finish = resolve; })).mockResolvedValueOnce(result('second'));
  await act(async () => { renderer = create(<ResultDetailScreen />); });
  mockID = 'second';
  await act(async () => { renderer.update(<ResultDetailScreen />); });
  await act(async () => { finish({ ...result('first'), runDate: '1999-01-01' }); });
  expect(text()).not.toContain('1999-01-01');
  expect(text()).toContain('인스타그램 스토리로 공유');
});

it('다시 편집 준비 중 나가면 초안과 화면을 바꾸지 않는다', async () => {
  jest.mocked(getResult).mockResolvedValueOnce(result('first'));
  let finish!: () => void;
  jest.mocked(FileSystem.getInfoAsync).mockReturnValueOnce(new Promise(resolve => { finish = () => resolve({ exists: true, isDirectory: false, uri: '', modificationTime: 0, size: 10 }); }));
  await act(async () => { renderer = create(<ResultDetailScreen />); });
  const button = renderer.root.findAll(node => node.props.title === '다시 편집' && typeof node.props.onPress === 'function')[0];
  await act(async () => { button.props.onPress(); });
  await act(async () => renderer.unmount());
  await act(async () => { finish(); });
  expect(mockLoadDraft).not.toHaveBeenCalled();
  expect(router.push).not.toHaveBeenCalled();
});

it('같은 기록으로 새로 만들기와 아래 삭제 버튼은 없고, 위 휴지통은 확인 창 없이 보관함으로 돌아가 되돌릴 수 있게 한다 (2026-12-26)', async () => {
  jest.mocked(getResult).mockResolvedValueOnce(result('first'));
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await act(async () => { renderer = create(<ResultDetailScreen />); });
  const titles = renderer.root.findAll(node => typeof node.props.title === 'string').map(node => node.props.title);
  expect(titles).not.toContain('같은 기록으로 새로 만들기');
  expect(titles).not.toContain('삭제');
  const trash = mockHeader.mock.calls.at(-1)?.[0].right;
  await act(async () => { trash?.props.onPress(); });
  expect(Alert.alert).not.toHaveBeenCalled();
  expect(mockRequestDelete).toHaveBeenCalledWith([{ kind: 'video', id: 'first' }]);
  expect(mockGoHome).toHaveBeenCalledTimes(1);
});

it('이전 기본 배경 파일이 없으면 원래 소재를 복원해 같은 편집값으로 연다', async () => {
  const saved = { ...result('first'), backgroundImagePath: 'file:///old/Documents/backgrounds/morning.jpg' };
  jest.mocked(getResult).mockResolvedValueOnce(saved);
  jest.mocked(FileSystem.getInfoAsync).mockResolvedValueOnce({ exists: false, isDirectory: false, uri: saved.backgroundImagePath })
    .mockResolvedValueOnce({ exists: true, isDirectory: false, uri: 'file:///Documents/backgrounds/morning.jpg', size: 100, modificationTime: 0 });
  jest.mocked(persistDefaultBackground).mockResolvedValueOnce('file:///Documents/backgrounds/morning.jpg');
  await act(async () => { renderer = create(<ResultDetailScreen />); });
  const button = renderer.root.findAll(node => node.props.title === '다시 편집' && typeof node.props.onPress === 'function')[0];
  await act(async () => { await button.props.onPress(); });
  expect(persistDefaultBackground).toHaveBeenCalledWith(expect.objectContaining({ id: 'morning' }));
  expect(mockLoadDraft).toHaveBeenCalledWith(expect.objectContaining({ backgroundImagePath: 'file:///Documents/backgrounds/morning.jpg', transform: saved.transform, track: saved.track }));
  expect(router.push).toHaveBeenCalledWith('/edit');
});

it('이전 배경 복원 중 화면을 떠나면 편집 화면으로 뒤늦게 이동하지 않는다', async () => {
  jest.mocked(getResult).mockResolvedValueOnce({ ...result('first'), backgroundImagePath: 'file:///Documents/backgrounds/evening.jpg' });
  jest.mocked(FileSystem.getInfoAsync).mockResolvedValueOnce({ exists: false, isDirectory: false, uri: '' });
  let finish!: (path: string) => void;
  jest.mocked(persistDefaultBackground).mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  await act(async () => { renderer = create(<ResultDetailScreen />); });
  const button = renderer.root.findAll(node => node.props.title === '다시 편집' && typeof node.props.onPress === 'function')[0];
  await act(async () => { button.props.onPress(); });
  await act(async () => renderer.unmount());
  await act(async () => finish('file:///Documents/backgrounds/evening.jpg'));
  expect(mockLoadDraft).not.toHaveBeenCalled();
  expect(router.push).not.toHaveBeenCalled();
});
