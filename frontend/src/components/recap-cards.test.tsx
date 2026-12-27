import { act, createElement } from 'react';
import { Share, Text } from 'react-native';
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
jest.mock('@/hooks/use-save-to-photos', () => ({ loadPhotoLibrary: jest.fn() }));
jest.mock('expo-symbols', () => ({ SymbolView: () => null }));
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

it('예시 리캡은 일곱 장을 오른쪽 탭으로 넘기고, 왼쪽 탭으로 돌아온다', async () => {
  const onEnd = jest.fn();
  await render({ recap: SAMPLE_RECAP, runs: SAMPLE_RUNS, sample: true, onClose: jest.fn(), onEnd });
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
  expect(onEnd).toHaveBeenCalledTimes(1);
});

it('기록 1건(E2)은 가장 많이 달린 달·언제 달렸나를 건너뛰어 다섯 장이고, 카드 5가 올해의 첫 러닝이다', async () => {
  mockGetRoute.mockResolvedValue({ coordinates: [{ latitude: 37.5, longitude: 127, timestamp: '' }, { latitude: 37.51, longitude: 127.01, timestamp: '' }] });
  const run: RecapRun = { id: 'only', date: new Date(2026, 10, 9, 7).toISOString(), distanceMeters: 5200, durationSeconds: 1800, isIndoor: false };
  await render({ recap: buildRecap([run], 2026, new Date(2026, 11, 26))!, runs: [run], sample: false, onClose: jest.fn() });
  expect(texts()).toContain('2026 RECAP · 1/5');
  await tap(300); await tap(300);
  expect(texts()).toContain('올해의 첫 러닝');
  expect(texts()).toContain('11월 9일');
  expect(mockGetRoute).toHaveBeenCalledWith('only');
});

it('경로가 없으면(E3) 카드 5가 뛴 날 달력과 실내 러닝 횟수로 바뀐다', async () => {
  mockGetRoute.mockResolvedValue({ coordinates: [] });
  const runs: RecapRun[] = [3, 2, 1].map(m => ({ id: `in-${m}`, date: new Date(2026, m - 1, 5, 19).toISOString(), distanceMeters: 6000, durationSeconds: 2100, isIndoor: true }));
  await render({ recap: buildRecap(runs, 2026, new Date(2026, 11, 26))!, runs, sample: false, onClose: jest.fn() });
  for (let i = 0; i < 4; i++) await tap(300);
  expect(texts()).toContain('2026 RECAP · 5/7');
  expect(texts()).toContain('올해 3일을 달렸어요.');
  expect(texts()).toContain('3회');
  expect(renderer.root.findAll(n => n.props.accessibilityLabel === '뛴 날 3일을 표시한 2026년 달력').length).toBeGreaterThan(0);
});

const press = (label: string) => act(async () => {
  renderer.root.find(n => typeof n.props.onPress === 'function' && n.findAllByType(Text).some(t => [t.props.children].flat().join('') === label)).props.onPress();
});

it('이 카드 공유를 누르면 나갈 이미지와 본문을 보여 주고, 공유하기는 그림 파일을 넘긴다', async () => {
  const shareSpy = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' });
  const { setStringAsync } = jest.requireMock('expo-clipboard');
  const { writeAsStringAsync } = jest.requireMock('expo-file-system/legacy');
  await render({ recap: SAMPLE_RECAP, runs: SAMPLE_RUNS, sample: true, onClose: jest.fn() });
  await press('이 카드 공유');
  expect(texts()).toContain('카드 1 공유');
  expect(texts()).toContain('올해 614 km. 제일 멀리 달린 날은 10월 18일 15.2 km 🏃');
  expect(texts()).toContain('2026 러닝 리캡 · 러너리');
  await press('본문 복사');
  expect(setStringAsync).toHaveBeenCalledWith(expect.stringContaining('내 리캡 만들기 https://apps.apple.com/'));
  await press('공유하기');
  expect(writeAsStringAsync).toHaveBeenCalledWith(expect.stringMatching(/^file:\/\/\/cache\/recap-total-/), 'BASE64', { encoding: 'base64' });
  expect(shareSpy).toHaveBeenCalledWith({ url: expect.stringMatching(/recap-total-.*\.png$/) });
});
