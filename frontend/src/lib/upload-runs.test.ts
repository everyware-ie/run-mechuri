import { uploadableBoards } from '@/components/run-uploads';
import { keepRuns, periodRuns, uploadRuns } from '@/hooks/use-upload-runs';
import type { BoardView } from '@/lib/drawing';
import type { BoardSummary } from '@/lib/runaries';
import type { RunRecord } from '../../modules/health-kit-bridge/src/HealthKitBridge.types';

// FRD: group-drawing §5 기록, 러닝을 마친 뒤 / §7 다시 꾸미기
jest.mock('expo-router', () => ({ router: {}, useFocusEffect: jest.fn() }));
jest.mock('@/components/runaries-art', () => ({ ThumbStack: () => null }));
jest.mock('@/lib/account', () => ({ accountEnabled: true, getSavedToken: async () => 'tok' }));
jest.mock('@/lib/drawing-cache', () => ({ loadCachedBoard: async () => null }));
jest.mock('@/lib/runary-records', () => ({ mergeRunRecords: (a: unknown[], b: unknown[]) => [...a, ...b], RUNARY_RECORD_PREFIX: 'runary:' }));
jest.mock('../../modules/run-tracking/src/RunTracking', () => ({ trackingEnabled: false, Tracking: null }));
let mockHealth: () => Promise<RunRecord[]>;
jest.mock('../../modules/health-kit-bridge/src/HealthKitBridgeModule', () => ({
  __esModule: true, default: { requestAuthorization: async () => true, getOutdoorRuns: () => mockHealth() },
}));

const run = (id: string, date: string, over: Partial<RunRecord> = {}) =>
  ({ id, date, distanceMeters: 5000, durationSeconds: 1800, hasRoute: true, ...over }) as RunRecord;
const points = [{ latitude: 0, longitude: 0 }, { latitude: 0.01, longitude: 0 }];
const boardWith = (startedAt: number | null) => ({
  cells: startedAt === null ? [] : [{ slot: 1, mine: true, record: { startedAt, distanceMeters: 3000, durationSeconds: 900, points } }],
}) as unknown as BoardView;

it('기간 안에 달린 것 중 경로가 있는 것만 보인다. 건강 앱을 못 읽어도 막히지 않는다', async () => {
  const period = { startDate: '2026-12-20', endDate: '2026-12-26' };
  mockHealth = async () => [run('a', '2026-12-26T01:00:00Z'), run('b', '2026-12-25T01:00:00Z', { hasRoute: false }), run('c', '2026-12-19T01:00:00Z')];
  expect((await periodRuns(period)).map((r) => r.id)).toEqual(['a']);
  mockHealth = async () => { throw new Error('권한 없음'); };
  expect(await periodRuns(period)).toEqual([]);
});

it('이미 올린 러닝은 올려 둔 경로를 그대로 쓴다', () => {
  const at = Date.parse('2026-12-25T01:00:00.700Z');
  const runs = uploadRuns([run('a', '2026-12-26T01:00:00Z'), run('b', '2026-12-25T01:00:00.700Z')], boardWith(Math.floor(at / 1000)));
  expect(runs.map((r) => [r.key, r.points])).toEqual([['a', null], ['b', points]]);
});

it('올린 러닝이 폰에 없으면 맨 앞에 넣어 다시 꾸밀 수 있게 한다', () => {
  const startedAt = Date.parse('2026-12-21T01:00:00Z') / 1000;
  const runs = uploadRuns([run('a', '2026-12-26T01:00:00Z')], boardWith(startedAt));
  expect(runs.map((r) => r.key)).toEqual(['uploaded', 'a']);
  expect(runs[0]).toMatchObject({ startedAt, distanceMeters: 3000, points });
  expect(uploadRuns([], boardWith(null))).toEqual([]);
});

it('러닝을 마친 뒤에는 내 차례인 것만, 곧 끝나는 것부터 셋까지 보인다', () => {
  const board = (id: string, endDate: string, over: Partial<BoardSummary> = {}): BoardSummary => ({
    id, name: id, startDate: '2026-12-20', endDate, closesAt: '', closed: false, filled: 1, members: 3, mine: false, thumbs: [], ...over,
  });
  const boards = [
    board('늦게', '2026-12-31'), board('올렸음', '2026-12-27', { mine: true }), board('내일', '2026-12-27'),
    board('기간 밖', '2026-12-28', { startDate: '2026-12-26' }), board('모레', '2026-12-28'), board('더 늦게', '2027-01-03'),
  ];
  const startedAt = Date.parse('2026-12-25T10:00:00+09:00') / 1000;
  expect(uploadableBoards(boards, startedAt, '2026-12-26').map((b) => b.id)).toEqual(['내일', '모레', '늦게']);
});

it('다시 읽었을 때 건강 앱을 못 읽어도 고를 수 있던 러닝을 빼지 않는다', () => {
  const before = uploadRuns([run('b', '2026-12-26T01:00:00Z'), run('a', '2026-12-25T01:00:00Z')], boardWith(null));
  expect(keepRuns(before, [])).toEqual(before);
  const added = uploadRuns([run('c', '2026-12-26T09:00:00Z'), run('a', '2026-12-25T01:00:00Z')], boardWith(null));
  expect(keepRuns(before, added).map((r) => r.key)).toEqual(['c', 'b', 'a']);
  expect(keepRuns(before, before)).toBe(before);
});
