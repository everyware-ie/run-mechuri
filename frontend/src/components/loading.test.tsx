import { act } from 'react';
import { Text } from 'react-native';
import { create, type ReactTestRenderer } from 'react-test-renderer';

import { Loading } from './loading';

// FRD: group-drawing §1 불러오는 동안
jest.mock('@/lib/drawing', () => ({ SLOW_AFTER_MS: 3000 }));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it('3초가 넘으면 기다려 달라고 한다', async () => {
  jest.useFakeTimers();
  let r!: ReactTestRenderer;
  await act(async () => { r = create(<Loading label="초대 불러오는 중" />); });
  const text = () => r.root.findByType(Text).props.children;
  await act(async () => { jest.advanceTimersByTime(2900); });
  expect(text()).toBe('');
  await act(async () => { jest.advanceTimersByTime(200); });
  expect(text()).toBe('잠시만 기다려 주세요');
  await act(async () => r.unmount());
  jest.useRealTimers();
});
