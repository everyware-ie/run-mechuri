import AsyncStorage from '@react-native-async-storage/async-storage';

import { recordRecapEvent, syncRecapRuns, toRecapUpload } from './recap-sync';

const mockRequest = jest.fn();
const mockGetRoute = jest.fn();
jest.mock('@react-native-async-storage/async-storage', () => jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@/lib/account', () => ({ accountEnabled: true, getSavedToken: async () => 'tok', request: (...a: unknown[]) => mockRequest(...a) }));
jest.mock('../../modules/health-kit-bridge/src/HealthKitBridgeModule', () => ({ __esModule: true, default: { getRoute: (id: string) => mockGetRoute(id) } }));
jest.spyOn(console, 'warn').mockImplementation(() => {});

const run = (id: string, isIndoor = false) => ({ id, date: '2026-10-18T06:00:00.000Z', distanceMeters: isIndoor ? null : 15200, durationSeconds: 5746, isIndoor });
const ROUTE = [{ latitude: 37.5, longitude: 127, timestamp: '2026-10-18T06:00:01.000Z' }];

beforeEach(async () => {
  await AsyncStorage.clear();
  await AsyncStorage.setItem('healthConsent.recap', 'yes');
  mockRequest.mockReset().mockResolvedValue({ ok: true });
  mockGetRoute.mockReset().mockResolvedValue({ coordinates: ROUTE });
});

test('시각은 Unix 초로, 경로는 위경도와 시각만 보낸다', () => {
  expect(toRecapUpload(run('a'), ROUTE)).toEqual({
    startedAt: 1792303200, distanceMeters: 15200, durationSeconds: 5746, isIndoor: false,
    points: [{ latitude: 37.5, longitude: 127, time: 1792303201 }],
  });
});

test('실내 기록은 경로를 읽지 않고 올리고, 올린 기록은 다음에 다시 올리지 않는다', async () => {
  await syncRecapRuns('tok', [run('out'), run('in', true)]);
  expect(mockGetRoute).toHaveBeenCalledTimes(1);
  expect(mockRequest.mock.calls.map(c => c[0])).toEqual(['/me/recap/runs/out', '/me/recap/runs/in']);
  mockRequest.mockClear();
  await syncRecapRuns('tok', [run('out'), run('in', true), run('new')]);
  expect(mockRequest.mock.calls.map(c => c[0])).toEqual(['/me/recap/runs/new']);
});

test('실패한 기록은 다음에 리캡을 열 때 다시 올린다', async () => {
  mockRequest.mockResolvedValueOnce({ ok: false, status: 500 });
  await syncRecapRuns('tok', [run('a'), run('b')]);
  mockRequest.mockClear();
  await syncRecapRuns('tok', [run('a'), run('b')]);
  expect(mockRequest.mock.calls.map(c => c[0])).toEqual(['/me/recap/runs/a']);
});

test('이벤트를 보내다 실패해도 던지지 않는다', async () => {
  mockRequest.mockRejectedValueOnce(new Error('offline'));
  await expect(recordRecapEvent('tok', 'SHARE_OPENED', 'route')).resolves.toBeUndefined();
  expect(JSON.parse(mockRequest.mock.calls[0][1].body)).toEqual({ kind: 'SHARE_OPENED', card: 'route' });
});

test('로그아웃하거나 계정이 바뀌면 남은 기록을 올리지 않는다', async () => {
  await syncRecapRuns('old-token', [run('a'), run('b')]);
  expect(mockRequest).not.toHaveBeenCalled();
});

test.each([null, 'no'])('저장 동의가 %s이면 건강 앱 달리기를 올리지 않는다', async (answer) => {
  if (answer) await AsyncStorage.setItem('healthConsent.recap', answer);
  else await AsyncStorage.removeItem('healthConsent.recap');
  await syncRecapRuns('tok', [run('a')]);
  expect(mockGetRoute).not.toHaveBeenCalled();
  expect(mockRequest).not.toHaveBeenCalled();
});
