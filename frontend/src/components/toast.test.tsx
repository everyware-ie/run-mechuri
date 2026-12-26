import { act } from 'react';
import { create, type ReactTestRenderer } from 'react-test-renderer';
import { AccessibilityInfo, Text } from 'react-native';

import { BottomToast, type ToastContent } from './toast';

jest.mock('expo-symbols', () => ({ SymbolView: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 34, left: 0, right: 0 }) }));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// FRD: common-rules §9 알림 (토스트)
let renderer: ReactTestRenderer;
const onHide = jest.fn();
const saved = (key: number): ToastContent => ({ key, title: '사진을 저장했어요', message: '사진 앱에서 볼 수 있어요' });
const texts = () => renderer.root.findAllByType(Text).map(node => node.props.children);

beforeEach(() => {
  jest.useFakeTimers();
  onHide.mockReset();
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
});
afterEach(async () => {
  await act(async () => renderer?.unmount());
  jest.useRealTimers();
  jest.restoreAllMocks();
});

it('3초 뒤 닫히고, 부모가 다시 그려져도 타이머가 다시 시작되지 않는다', async () => {
  await act(async () => { renderer = create(<BottomToast toast={saved(1)} onHide={onHide} />); });
  expect(texts()).toEqual(['사진을 저장했어요', '사진 앱에서 볼 수 있어요']);
  expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith('사진을 저장했어요, 사진 앱에서 볼 수 있어요');
  await act(async () => { jest.advanceTimersByTime(2000); });
  // 같은 key의 새 객체로 다시 그려도 그대로다.
  await act(async () => { renderer.update(<BottomToast toast={saved(1)} onHide={onHide} />); });
  await act(async () => { jest.advanceTimersByTime(1200); });
  await act(async () => { jest.runOnlyPendingTimers(); });
  expect(onHide).toHaveBeenCalledTimes(1);
  expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledTimes(1);
});

it('버튼이 있으면 5초 동안 보이고 누르면 동작을 실행하고 닫힌다', async () => {
  const onAction = jest.fn();
  await act(async () => {
    renderer = create(<BottomToast toast={{ key: 2, title: '사진 저장 권한이 필요해요', actionLabel: '설정', onAction }} onHide={onHide} />);
  });
  await act(async () => { jest.advanceTimersByTime(3500); });
  expect(onHide).not.toHaveBeenCalled();
  const button = renderer.root.findAll(node => node.props.accessibilityRole === 'button' && typeof node.props.onPress === 'function')[0];
  await act(async () => { button.props.onPress(); });
  await act(async () => { jest.runOnlyPendingTimers(); });
  expect(onAction).toHaveBeenCalledTimes(1);
  expect(onHide).toHaveBeenCalledTimes(1);
});

it('손을 대고 있는 동안은 남은 시간이 멈추고, 떼면 남은 만큼만 더 보인다 (common-rules §9)', async () => {
  await act(async () => {
    renderer = create(<BottomToast toast={{ key: 3, title: '영상 2개 삭제됨', icon: 'none', actionLabel: '되돌리기', onAction: jest.fn() }} onHide={onHide} />);
  });
  const card = renderer.root.findAll(node => typeof node.props.onTouchStart === 'function')[0];
  await act(async () => { jest.advanceTimersByTime(3000); });
  await act(async () => { card.props.onTouchStart(); });
  await act(async () => { jest.advanceTimersByTime(20000); });
  expect(onHide).not.toHaveBeenCalled();
  await act(async () => { card.props.onTouchEnd(); });
  await act(async () => { jest.advanceTimersByTime(1500); });
  expect(onHide).not.toHaveBeenCalled();
  await act(async () => { jest.advanceTimersByTime(1000); });
  expect(onHide).toHaveBeenCalledTimes(1);
});

it('VoiceOver가 읽는 동안은 시간이 가지 않는다 (common-rules §9)', async () => {
  let finished = () => {};
  jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(true);
  jest.spyOn(AccessibilityInfo, 'addEventListener').mockImplementation(((name: string, callback: () => void) => {
    if (name === 'announcementFinished') finished = callback;
    return { remove: jest.fn() };
  }) as never);
  await act(async () => {
    renderer = create(<BottomToast toast={{ key: 4, title: '영상 1개 삭제됨', actionLabel: '되돌리기', onAction: jest.fn() }} onHide={onHide} />);
  });
  await act(async () => { jest.advanceTimersByTime(7000); });
  expect(onHide).not.toHaveBeenCalled();
  await act(async () => { finished(); });
  await act(async () => { jest.advanceTimersByTime(5500); });
  expect(onHide).toHaveBeenCalledTimes(1);
});

it('알림이 없으면 아무것도 그리지 않는다', async () => {
  await act(async () => { renderer = create(<BottomToast toast={null} onHide={onHide} />); });
  expect(renderer.toJSON()).toBeNull();
});
