import { act } from 'react';
import { Text } from 'react-native';
import { create, type ReactTestRenderer } from 'react-test-renderer';

import { NoRuns } from './no-runs';

// FRD: group-drawing §5 올릴 기록이 없을 때
jest.mock('@react-native-async-storage/async-storage', () => jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('expo-router', () => ({ router: { dismissTo: jest.fn() } }));
jest.mock('@/lib/navigation', () => ({ goBackOrHome: jest.fn() }));
jest.mock('../../modules/run-tracking/src/RunTracking', () => ({ trackingEnabled: true }));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const texts = async (today: string) => {
  let r!: ReactTestRenderer;
  await act(async () => { r = create(<NoRuns endDate="2026-12-26" today={today} />); });
  const found = r.root.findAllByType(Text).map((n) => [n.props.children].flat().join(''));
  await act(async () => r.unmount());
  return found;
};

it('끝나기 전이면 달리러 가게 하고, 그사이 끝났으면 끝났다고만 알린다', async () => {
  expect(await texts('2026-12-26')).toEqual(expect.arrayContaining(['오늘 밤 12시까지 한 번만 뛰면 돼요', '달리러 갈게요', '나중에 달릴게요']));
  const over = await texts('2026-12-27');
  expect(over).toEqual(expect.arrayContaining(['끝난 러너리즈라 더 올릴 수 없어요', '닫기']));
  expect(over).not.toContain('달리러 갈게요');
});
