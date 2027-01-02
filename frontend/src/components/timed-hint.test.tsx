import { act } from 'react';
import { create, type ReactTestRenderer } from 'react-test-renderer';
import { Text } from 'react-native';

import { HINT_MS, TimedHint } from './timed-hint';

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let renderer: ReactTestRenderer;
beforeEach(() => jest.useFakeTimers());
afterEach(async () => { await act(async () => renderer?.unmount()); jest.useRealTimers(); });

it('2초 보이고 사라지며, 만지는 것을 가리지 않는다', async () => {
  const onDone = jest.fn();
  await act(async () => { renderer = create(<TimedHint text="끌어서 옮기고" onDone={onDone} />); });
  expect(renderer.root.findByType(Text).props.children).toBe('끌어서 옮기고');
  expect(renderer.root.findAll((n) => n.props.pointerEvents === 'none').length).toBeGreaterThan(0);
  await act(async () => { jest.advanceTimersByTime(HINT_MS - 1); });
  expect(onDone).not.toHaveBeenCalled();
  await act(async () => { jest.advanceTimersByTime(1000); });
  expect(onDone).toHaveBeenCalledTimes(1);
  expect(HINT_MS).toBe(2000);
});
