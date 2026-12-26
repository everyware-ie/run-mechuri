import { act } from 'react';
import { create, type ReactTestRenderer } from 'react-test-renderer';
import { Text } from 'react-native';

import { RunUploads } from '@/components/run-uploads';
import type { BoardSummary } from '@/lib/runaries';

// FRD: group-drawing §5 러닝을 마친 뒤
let mockToken: string | null;
let mockBoards: () => Promise<{ ongoing: BoardSummary[] }>;
const mockPush = jest.fn();
// jest.mock 팩토리는 import보다 먼저 실행된다
// eslint-disable-next-line @typescript-eslint/no-require-imports
jest.mock('expo-router', () => ({ router: { push: (to: unknown) => mockPush(to) }, useFocusEffect: (f: () => void) => require('react').useEffect(f, [f]) }));
jest.mock('@/components/runaries-art', () => ({ ThumbStack: () => null }));
jest.mock('@/lib/account', () => ({ accountEnabled: true, getSavedToken: async () => mockToken }));
jest.mock('@/lib/runary-records', () => ({ RUNARY_RECORD_PREFIX: 'runary:' }));
jest.mock('@/lib/drawing', () => ({ ...jest.requireActual('@/lib/drawing'), myBoards: () => mockBoards() }));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const board = (id: string, endDate: string) => ({
  id, name: id, startDate: '2026-12-20', endDate, closed: false, members: 2, filled: 1, mine: false, thumbs: [],
}) as unknown as BoardSummary;
let ui: ReactTestRenderer;
const render = async () => { await act(async () => { ui = create(<RunUploads recordID="r1" startedAt={Date.parse('2026-12-26T01:00:00Z') / 1000} />); }); };
const texts = () => ui.root.findAllByType(Text).map((n) => [n.props.children].flat().join(''));

beforeEach(() => {
  jest.useFakeTimers({ now: Date.parse('2026-12-26T03:00:00Z') });
  mockPush.mockClear();
  mockToken = 'tok';
  mockBoards = async () => ({ ongoing: [board('늦은 것', '2026-12-31'), board('이른 것', '2026-12-27')] });
});
afterEach(async () => { await act(async () => ui.unmount()); jest.useRealTimers(); });

it('끝나는 날이 가까운 것부터 보이고, 누르면 이 러닝이 골라진 채로 연다', async () => {
  await render();
  expect(texts()).toEqual(['이른 것', '내 차례예요 · 1일 남음', '올리기', '늦은 것', '내 차례예요 · 5일 남음', '올리기']);
  await act(async () => { ui.root.findByProps({ accessibilityLabel: '이른 것에 이 러닝 올리기' }).props.onPress(); });
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/drawing/pick', params: { id: '이른 것', run: 'runary:r1' } });
});

it('로그인하지 않았거나 목록을 받지 못하면 아무것도 보이지 않는다', async () => {
  mockToken = null;
  await render();
  expect(ui.toJSON()).toBeNull();
  await act(async () => ui.unmount());
  mockToken = 'tok';
  mockBoards = async () => { throw new Error('연결 끊김'); };
  await render();
  expect(ui.toJSON()).toBeNull();
});
