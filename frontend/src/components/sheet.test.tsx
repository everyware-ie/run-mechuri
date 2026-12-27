import { act } from 'react';
import { Modal, Text } from 'react-native';
import { create, type ReactTestRenderer } from 'react-test-renderer';

import { BottomSheet, CenterDialog } from './sheet';

// FRD: group-drawing §1 러너리즈의 창
let mockFocused = true;
jest.mock('expo-router', () => ({ useIsFocused: () => mockFocused }));
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it('창을 연 채 다른 화면이 열리면 가리지 않게 감추고, 닫은 것으로 치지 않는다', async () => {
  const onClose = jest.fn();
  const both = () => (
    <>
      <BottomSheet visible onClose={onClose}><Text>아래</Text></BottomSheet>
      <CenterDialog visible onClose={onClose} title="가운데"><Text>말</Text></CenterDialog>
    </>
  );
  let r!: ReactTestRenderer;
  const shown = () => r.root.findAllByType(Modal).map((m) => m.props.visible);
  await act(async () => { r = create(both()); });
  expect(shown()).toEqual([true, true]);
  mockFocused = false;
  await act(async () => { r.update(both()); });
  expect(shown()).toEqual([false, false]);
  mockFocused = true;
  await act(async () => { r.update(both()); });
  expect(shown()).toEqual([true, true]);
  expect(onClose).not.toHaveBeenCalled();
  await act(async () => r.unmount());
});
