import { act, createElement } from 'react';
import { create, type ReactTestRenderer } from 'react-test-renderer';
import { Text } from 'react-native';

import { StartupLoading } from './startup-loading';

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

test('시작 화면은 5초 뒤에만 대기 안내를 표시한다', () => {
  jest.useFakeTimers();
  let screen!: ReactTestRenderer;
  try {
    act(() => { screen = create(createElement(StartupLoading)); });
    const labels = () => screen.root.findAllByType(Text).map(node => node.props.children);
    act(() => { jest.advanceTimersByTime(4999); });
    expect(labels()).toContain('Runary');
    expect(labels()).not.toContain('잠시만 기다려 주세요');
    act(() => { jest.advanceTimersByTime(1); });
    expect(labels()).toContain('잠시만 기다려 주세요');
  } finally {
    act(() => screen.unmount());
    jest.useRealTimers();
  }
});
