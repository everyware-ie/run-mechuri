import { IDENTITY_STAMP, STAMP_LAYOUTS, stampLayoutDescriptors, computeStampBounds, computeStampHitRects } from './route-preview';
import { estimateStampTextWidth } from '@/lib/stamp-columns';
import type { RunRecord } from '../../modules/health-kit-bridge/src/HealthKitBridge.types';
jest.mock('@shopify/react-native-skia', () => ({}));
jest.mock('react-native-reanimated', () => ({ __esModule: true, default: {} }));
jest.mock('react-native-worklets', () => ({}));
jest.mock('expo-router', () => ({}));
const run: RunRecord = { id: 'volt-test', date: '2026-12-11T00:00:00Z', distanceMeters: 5240,
  durationSeconds: 1792, averagePaceSecPerKm: 342, averageHeartRate: 148,
  activeCalories: 312, averageCadence: 172, elevationAscendedMeters: 24, hasRoute: true };
const config = { ...IDENTITY_STAMP, layout: 'volt' as const };
const values = (record = run, settings = config) => stampLayoutDescriptors(record, settings, 1).texts.filter(n => n.key.startsWith('volt-value'));
it('코너 바로 다음에 볼트를 제공하고 샘플 여섯 항목을 3열 2행에 배치한다', () => {
  expect(STAMP_LAYOUTS.slice(0, 2).map(l => l.id)).toEqual(['corner', 'volt']);
  const nodes = values();
  expect(nodes.map(n => n.text)).toEqual(['5\'42"/km', '29:52', '148bpm', '312kcal', '172spm', '24m']);
  expect(new Set(nodes.map(n => n.x)).size).toBe(3);
  expect(new Set(nodes.map(n => n.y)).size).toBe(2);
  expect(computeStampHitRects(run, config)).toHaveLength(8); // 여섯 항목과 위아래 구분선
  expect(stampLayoutDescriptors(run, config, 1).rects).toHaveLength(2);
  expect(nodes.slice(0, 3).map(n => n.x)).toEqual(nodes.slice(3).map(n => n.x));
});
it('선택 지표가 없어도 여섯 칸을 유지하고 실제 0과 누락을 구분한다', () => {
  const missing = { ...run, averageHeartRate: undefined, activeCalories: undefined, averageCadence: NaN, elevationAscendedMeters: 0 };
  expect(values(missing).map(n => n.text).slice(2)).toEqual(['—', '—', '—', '0m']);
  expect(values(missing).map(n => [n.x, n.y])).toEqual(values().map(n => [n.x, n.y]));
});
it('끄기·이동·크기·글자 색을 반영하고 진행률에 따라 요약값이 바뀌지 않는다', () => {
  const settings = { ...config, scale: 1.5, position: { x: 80, y: -100 }, textColor: 'black' as const,
    enabled: { ...config.enabled, calories: false } };
  const nodes = values(run, settings);
  expect(nodes).toHaveLength(5);
  expect(nodes.every(n => n.color === '#111111')).toBe(true);
  expect(stampLayoutDescriptors(run, settings, .1)).toEqual(stampLayoutDescriptors(run, settings, 1));
  expect(computeStampBounds(run, settings)).not.toBeNull();
  expect(values(run, { ...config, hidden: true })).toHaveLength(0);
});
it('긴 시간·큰 값에서도 다음 열의 숫자와 겹치지 않는다', () => {
  const nodes = values({ ...run, durationSeconds: 360000, averagePaceSecPerKm: 10000, activeCalories: 1234567 });
  for (const n of nodes) expect(estimateStampTextWidth(n.text, n.size)).toBeLessThanOrEqual(260.01);
});
