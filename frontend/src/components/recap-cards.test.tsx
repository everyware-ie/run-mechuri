import { act, createElement } from 'react';
import { Linking, Text } from 'react-native';
import { create, type ReactTestRenderer } from 'react-test-renderer';

import { buildRecap } from '@/lib/recap';
import { SAMPLE_RECAP, SAMPLE_RUNS } from '@/lib/recap-sample';

import type { RecapRun } from '../../modules/health-kit-bridge/src/HealthKitBridge.types';
import { RecapCards } from './recap-cards';

const mockGetRoute = jest.fn();
const mockShot = { encodeToBase64: () => 'BASE64' };
jest.mock('@shopify/react-native-skia', () => ({ makeImageFromView: jest.fn(async () => mockShot) }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));
jest.mock('expo-file-system/legacy', () => ({ cacheDirectory: 'file:///cache/', writeAsStringAsync: jest.fn(async () => undefined), EncodingType: { Base64: 'base64' } }));
jest.mock('@/lib/recap-sync', () => ({ recordRecapEvent: jest.fn() }));
const mockStory = jest.fn(async (_path: string) => undefined);
const mockSticker = jest.fn(async (_path: string, _top: string, _bottom: string) => undefined);
// import보다 먼저 불리는 factory 안에서 만든다. 62번 빌드 흉내는 shareStickerToStory를 지운다
jest.mock('../../modules/instagram-story-share/src/InstagramStoryShareModule', () => ({ __esModule: true, default: {
  shareImageToStory: (p: string) => mockStory(p),
  shareStickerToStory: (p: string, t: string, b: string) => mockSticker(p, t, b),
} }));
const mockStoryModule = (): { shareStickerToStory?: unknown } => jest.requireMock('../../modules/instagram-story-share/src/InstagramStoryShareModule').default;
jest.mock('@/hooks/use-save-to-photos', () => ({ loadPhotoLibrary: jest.fn() }));
jest.mock('expo-symbols', () => ({ SymbolView: () => null }));
const mockSelect = jest.fn(async () => undefined);
jest.mock('expo-router', () => ({ useIsFocused: () => true, router: { push: jest.fn(), replace: jest.fn(), canDismiss: jest.fn(() => false) } }));
jest.mock('@/state/creation-flow', () => ({ useCreationFlow: () => ({ setSelectedRun: mockSelect }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('../../modules/health-kit-bridge/src/HealthKitBridgeModule', () => ({ __esModule: true, default: { getRoute: (id: string) => mockGetRoute(id) } }));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let renderer: ReactTestRenderer;
afterEach(async () => { await act(async () => renderer?.unmount()); });

const texts = () => renderer.root.findAllByType(Text).map(t => [t.props.children].flat(3).join('')).join('\n');
const tap = (x: number) => act(async () => {
  renderer.root.find(n => n.props.accessibilityHint?.startsWith('오른쪽을 누르면')).props.onPress({ nativeEvent: { pageX: x } });
});
const render = (props: Parameters<typeof RecapCards>[0]) => act(async () => { renderer = create(createElement(RecapCards, props)); });

it('예시 리캡은 일곱 장을 오른쪽 탭으로 넘기고, 왼쪽 탭으로 돌아온다. 끝까지 넘기면 꾸밀 기록이 없어 닫는다', async () => {
  const onClose = jest.fn();
  await render({ recap: SAMPLE_RECAP, runs: SAMPLE_RUNS, sample: true, token: null, onClose });
  expect(texts()).toContain('82일 동안 614 km를 달렸어요.');
  expect(texts()).toContain('예시');
  await tap(300);
  expect(texts()).toContain('5월에 가장 멀리 달렸어요. 82 km.');
  await tap(10);
  expect(texts()).toContain('2026 RECAP · 1/7');
  for (let i = 0; i < 6; i++) await tap(300);
  expect(texts()).toContain('나의 2026');
  expect(texts()).toContain('꾸준한 새벽 러너');
  await tap(300);
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('아래 안내 글은 버튼처럼 보이지 않고, 눌러도 카드 오른쪽을 누른 것처럼 다음 카드로 넘어간다', async () => {
  await render({ recap: SAMPLE_RECAP, runs: SAMPLE_RUNS, sample: true, token: null, onClose: jest.fn() });
  expect(texts()).toContain('눌러서 다음');
  expect(texts()).not.toContain('›');
  await act(async () => { renderer.root.find(n => n.props.accessibilityLabel === '다음 카드').props.onPress(); });
  expect(texts()).toContain('5월에 가장 멀리 달렸어요. 82 km.');
});

it('기록 1건(E2)은 가장 많이 달린 달·언제 달렸나를 건너뛰어 다섯 장이고, 카드 5가 2026년의 첫 러닝이다', async () => {
  mockGetRoute.mockResolvedValue({ coordinates: [{ latitude: 37.5, longitude: 127, timestamp: '' }, { latitude: 37.51, longitude: 127.01, timestamp: '' }] });
  const run: RecapRun = { id: 'only', date: new Date(2026, 10, 9, 7).toISOString(), distanceMeters: 5200, durationSeconds: 1800, isIndoor: false };
  await render({ recap: buildRecap([run], 2026, new Date(2026, 11, 26))!, runs: [run], sample: false, token: 'tok', onClose: jest.fn() });
  expect(texts()).toContain('2026 RECAP · 1/5');
  await tap(300); await tap(300);
  expect(texts()).toContain('2026년의 첫 러닝');
  expect(texts()).toContain('11월 9일');
  expect(mockGetRoute).toHaveBeenCalledWith('only');
});

it('경로가 없으면(E3) 카드 5가 뛴 날 달력과 실내 러닝 횟수로 바뀐다', async () => {
  mockGetRoute.mockResolvedValue({ coordinates: [] });
  const runs: RecapRun[] = [3, 2, 1].map(m => ({ id: `in-${m}`, date: new Date(2026, m - 1, 5, 19).toISOString(), distanceMeters: 6000, durationSeconds: 2100, isIndoor: true }));
  await render({ recap: buildRecap(runs, 2026, new Date(2026, 11, 26))!, runs, sample: false, token: 'tok', onClose: jest.fn() });
  for (let i = 0; i < 4; i++) await tap(300);
  expect(texts()).toContain('2026 RECAP · 5/7');
  expect(texts()).toContain('2026년에 3일을 달렸어요.');
  expect(texts()).toContain('3회');
  expect(renderer.root.findAll(n => n.props.accessibilityLabel === '뛴 날 3일을 표시한 2026년 달력').length).toBeGreaterThan(0);
});

const press = (label: string) => act(async () => {
  // 카드 안의 버튼은 넘기기 영역 안에 있어 가장 안쪽 것을 누른다
  renderer.root.findAll(n => typeof n.props.onPress === 'function' && n.findAllByType(Text).some(t => [t.props.children].flat().join('') === label)).at(-1)!.props.onPress();
});

it('이 카드 공유를 누르면 나갈 이미지와 본문을 보여 주고, Instagram 공유는 카드를 스티커로 넘긴다', async () => {
  jest.spyOn(Linking, 'canOpenURL').mockResolvedValue(true);
  const { setStringAsync } = jest.requireMock('expo-clipboard');
  const { writeAsStringAsync } = jest.requireMock('expo-file-system/legacy');
  await render({ recap: SAMPLE_RECAP, runs: SAMPLE_RUNS, sample: true, token: null, onClose: jest.fn() });
  await press('이 카드 공유');
  expect(texts()).toContain('카드 1 공유');
  expect(texts()).toContain('2026년 614 km. 제일 멀리 달린 날은 10월 18일 15.2 km 🏃');
  expect(texts()).toContain('Runary');
  await press('본문 복사');
  expect(setStringAsync).toHaveBeenCalledWith(expect.stringContaining('내 리캡 만들기 https://apps.apple.com/'));
  await press('Instagram 공유');
  expect(writeAsStringAsync).toHaveBeenCalledWith(expect.stringMatching(/^file:\/\/\/cache\/recap-sticker-total-/), 'BASE64', { encoding: 'base64' });
  expect(mockSticker).toHaveBeenCalledWith(expect.stringMatching(/recap-sticker-total-.*\.png$/), '#0B0D10', '#0B0D10');
  expect(mockStory).not.toHaveBeenCalled();
});

it('스티커 함수가 없는 빌드(62)는 액자 그림을 스토리 배경으로 넘긴다', async () => {
  jest.spyOn(Linking, 'canOpenURL').mockResolvedValue(true);
  const sticker = mockStoryModule().shareStickerToStory;
  delete mockStoryModule().shareStickerToStory;
  try {
    await render({ recap: SAMPLE_RECAP, runs: SAMPLE_RUNS, sample: true, token: null, onClose: jest.fn() });
    await press('이 카드 공유');
    await press('Instagram 공유');
    expect(mockStory).toHaveBeenCalledWith(expect.stringMatching(/recap-frame-total-.*\.png$/));
  } finally {
    mockStoryModule().shareStickerToStory = sticker;
  }
});

const ROUTE = [{ latitude: 37.5, longitude: 127, timestamp: '' }, { latitude: 37.51, longitude: 127.01, timestamp: '' }];
const outdoor = (m: number, km: number): RecapRun => ({ id: `out-${m}`, date: new Date(2026, m - 1, 18, 6).toISOString(), distanceMeters: km * 1000, durationSeconds: km * 378, isIndoor: false });

it('카드 7 다음(N1)은 고른 날을 경로 꾸미기로 넘겨 배경 선택을 연다', async () => {
  const { router } = jest.requireMock('expo-router');
  mockGetRoute.mockResolvedValue({ coordinates: ROUTE, metrics: { activeCalories: 900 } });
  const runs = [outdoor(10, 15.2), outdoor(4, 5), outdoor(1, 5.1)];
  await render({ recap: buildRecap(runs, 2026, new Date(2026, 11, 26))!, runs, sample: false, token: 'tok', onClose: jest.fn() });
  for (let i = 0; i < 7; i++) await tap(300);
  expect(texts()).toContain('2026년의 그 길,\n영상으로도 남겨 볼까요?');
  await press('10월 18일 경로 꾸미기');
  expect(mockSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'out-10', distanceMeters: 15200, hasRoute: true, activeCalories: 900 }), expect.objectContaining({ coordinates: ROUTE }), expect.any(Function));
  expect(router.push).toHaveBeenCalledWith('/background-selection');
});

it('경로가 없는 날이면(E3) N1 대신 기록 선택으로 보낸다', async () => {
  const { router } = jest.requireMock('expo-router');
  router.push.mockClear();
  mockGetRoute.mockResolvedValue({ coordinates: [] });
  const runs = [outdoor(10, 15.2), outdoor(4, 5), outdoor(1, 5.1)];
  await render({ recap: buildRecap(runs, 2026, new Date(2026, 11, 26))!, runs, sample: false, token: 'tok', onClose: jest.fn() });
  for (let i = 0; i < 7; i++) await tap(300);
  expect(router.push).toHaveBeenCalledWith('/record-selection');
});

it('경로를 읽다 실패하면 달력 대신 다시 시도를 보여 주고, 누르면 다시 읽는다', async () => {
  mockGetRoute.mockReset().mockRejectedValueOnce(new Error('busy')).mockResolvedValue({ coordinates: ROUTE });
  const runs = [outdoor(10, 15.2), outdoor(4, 5), outdoor(1, 5.1)];
  await render({ recap: buildRecap(runs, 2026, new Date(2026, 11, 26))!, runs, sample: false, token: 'tok', onClose: jest.fn() });
  for (let i = 0; i < 4; i++) await tap(300);
  expect(texts()).toContain('경로를 읽지 못했어요');
  await press('다시 시도');
  expect(mockGetRoute).toHaveBeenCalledTimes(2);
  expect(texts()).not.toContain('경로를 읽지 못했어요');
});

it('공유 창을 열면 리캡을 시작한 계정으로 카드를 남긴다', async () => {
  const { recordRecapEvent } = jest.requireMock('@/lib/recap-sync');
  mockGetRoute.mockResolvedValue({ coordinates: ROUTE });
  const runs = [outdoor(10, 15.2), outdoor(4, 5), outdoor(1, 5.1)];
  await render({ recap: buildRecap(runs, 2026, new Date(2026, 11, 26))!, runs, sample: false, token: 'tok', onClose: jest.fn() });
  await press('이 카드 공유');
  expect(recordRecapEvent).toHaveBeenCalledWith('tok', 'SHARE_OPENED', 'total');
});
