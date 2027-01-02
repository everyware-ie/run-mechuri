import { act } from 'react';
import { create, type ReactTestRenderer } from 'react-test-renderer';
import { Alert } from 'react-native';

import ShareScreen from '../app/share';

// FRD: home-and-library §2-2 결과물에서 할 수 있는 것(편집), export-and-share §2 만드는 동안
jest.mock('expo-symbols', () => ({ SymbolView: () => null }));
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('@/components/result-view', () => ({ ResultView: () => null }));
jest.mock('@/components/route-thumbnail', () => ({ RouteThumbnail: () => null }));
jest.mock('@/components/screen-header', () => ({ ScreenHeader: () => null }));
const mockGoHome = jest.fn();
const mockBack = jest.fn();
jest.mock('@/lib/navigation', () => ({ goHome: () => mockGoHome(), goBackOrHome: () => mockBack() }));
const mockClear = jest.fn(async () => {});
jest.mock('@/lib/draft-store', () => ({ clearDraft: () => mockClear() }));
const mockAdd = jest.fn(async (_r: { id: string; outputPath: string }) => {});
const mockReplace = jest.fn(async (_id: string, _r: { outputPath: string }) => true);
jest.mock('@/lib/results-store', () => ({ addResult: (r: never) => mockAdd(r), replaceResult: (id: string, r: never) => mockReplace(id, r) }));
let mockGone = new Set<string>();
jest.mock('@/lib/pending-delete', () => ({ deleteState: () => ({ gone: mockGone }) }));
jest.mock('@/lib/background-storage', () => ({ isVideoBackground: () => false }));
jest.mock('@/state/update-prompt-hold', () => ({ holdUpdatePrompt: () => () => {} }));
let mockDraft: Record<string, unknown>;
const mockReset = jest.fn();
const mockSource = jest.fn();
jest.mock('@/state/creation-flow', () => ({ useCreationFlow: () => ({ draft: mockDraft, reset: mockReset, setSourceResult: mockSource }) }));
const mockRender = jest.fn();
const mockFinish = jest.fn();
jest.mock('../../modules/route-renderer/src/RouteRendererModule', () => ({
  __esModule: true, default: { addListener: () => ({ remove: () => {} }), renderClip: () => mockRender(), cancelRender: jest.fn(), finishRender: (...a: unknown[]) => mockFinish(...a) },
}));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { ResultView } = jest.requireMock('@/components/result-view');
let renderer: ReactTestRenderer;
const open = async () => {
  await act(async () => { renderer = create(<ShareScreen />); });
  await act(async () => { await new Promise((done) => setTimeout(done, 5)); });
};
const view = () => renderer.root.findByType(ResultView).props;
beforeEach(() => {
  jest.clearAllMocks(); mockGone = new Set();
  mockRender.mockResolvedValue({ outputPath: 'file:///new.mp4', jobId: 'j' });
  mockReplace.mockResolvedValue(true);
  mockDraft = {
    selectedRun: { id: 'run', date: '2026-12-10', distanceMeters: 5000, durationSeconds: 1800, averagePaceSecPerKm: 360 }, track: { coordinates: [] },
    backgroundImagePath: 'file:///bg.jpg', preset: 'default-drawing', transform: { x: 0, y: 0, scale: 1, rotationDeg: 0 },
    smoothOptions: { smooth: 0, corner: 0 }, stampConfig: { mode: 'always', caption: '', enabled: {}, position: { x: 0, y: 0 } },
  };
});
afterEach(async () => { await act(async () => renderer?.unmount()); jest.restoreAllMocks(); });

it('처음 만든 것은 홈에 저장하고, 뒤로 가서 고치면 그 영상을 바꾸게 기억한다', async () => {
  await open();
  const made = mockAdd.mock.calls[0][0];
  expect(made).toMatchObject({ outputPath: 'file:///new.mp4' });
  expect(mockReplace).not.toHaveBeenCalled();
  expect(mockSource).toHaveBeenCalledWith(made.id);
  expect(view()).toMatchObject({ hint: '홈에 저장했어요', result: { outputPath: 'file:///new.mp4' } });
  expect(mockFinish).toHaveBeenCalledWith('j', true);
  await act(async () => { view().onHintDone(); });
  expect(view().hint).toBeNull();
  await act(async () => { view().right.props.onPress(); });
  expect([mockReset.mock.calls.length, mockGoHome.mock.calls.length]).toEqual([1, 1]);
});

it('있던 것을 고쳤으면 그 자리의 영상을 바꾼다', async () => {
  mockDraft.sourceResultId = 'old';
  await open();
  expect(mockReplace).toHaveBeenCalledWith('old', expect.objectContaining({ outputPath: 'file:///new.mp4' }));
  expect(mockAdd).not.toHaveBeenCalled();
  expect(mockSource).toHaveBeenCalledWith('old');
  expect(view().hint).toBe('고친 영상으로 바꿨어요');
});

it('고치는 사이 원래 것을 지웠으면 되돌릴 시간이 남았어도 새로 저장한다', async () => {
  mockDraft.sourceResultId = 'old';
  mockGone = new Set(['video:old']);
  await open();
  expect(mockReplace).not.toHaveBeenCalled();
  expect(mockAdd).toHaveBeenCalledTimes(1);
  expect(view().hint).toBe('홈에 저장했어요');
  await act(async () => renderer.unmount());
  jest.clearAllMocks(); mockGone = new Set(); mockReplace.mockResolvedValue(false);
  await open();
  expect(mockSource).not.toHaveBeenCalledWith('old');
  expect(view().hint).toBe('홈에 저장했어요');
});

it('만들지 못하면 원래 영상을 그대로 두고 편집으로 돌아간다', async () => {
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  mockDraft.sourceResultId = 'old';
  mockRender.mockRejectedValue(new Error('encode'));
  await open();
  expect([mockReplace.mock.calls.length, mockAdd.mock.calls.length, mockClear.mock.calls.length]).toEqual([0, 0, 0]);
  await act(async () => { alert.mock.calls[0][2]?.[0].onPress?.(); });
  expect(mockBack).toHaveBeenCalledTimes(1);
});
