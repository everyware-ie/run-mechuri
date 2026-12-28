import { act, createElement } from 'react';
import { Text } from 'react-native';
import { create, type ReactTestRenderer } from 'react-test-renderer';

import { groupBySource } from '@/lib/recap';

import { RecapSourcePick } from './recap-source-pick';

jest.mock('expo-symbols', () => ({ SymbolView: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let renderer: ReactTestRenderer;
afterEach(async () => { await act(async () => renderer?.unmount()); });
const texts = () => renderer.root.findAllByType(Text).map(t => [t.props.children].flat(3).join('')).join('\n');
const press = (label: string) => act(async () => {
  renderer.root.findAll(n => typeof n.props.onPress === 'function' && n.findAllByType(Text).some(t => [t.props.children].flat(3).join('') === label)).at(-1)!.props.onPress();
});
const run = (i: number, sourceId: string, km: number, sourceName = '') =>
  ({ id: `r${i}`, date: '2026-03-01T07:00:00Z', distanceMeters: km * 1000, durationSeconds: 1800, isIndoor: false, sourceId, sourceName });

it('기록이 가장 많은 앱이 골라져 있고, 다른 앱을 고르면 그 앱의 기록으로 만든다 (시안 R3b)', async () => {
  const sources = groupBySource([run(1, 'com.apple.health.A', 10), run(2, 'com.apple.health.B', 5), run(3, 'com.nike.nikeplus-gps', 10, 'Nike Run Club')]);
  const onPick = jest.fn();
  await act(async () => { renderer = create(createElement(RecapSourcePick, { sources, onPick, onClose: jest.fn() })); });
  expect(texts()).toContain('Apple 피트니스 기록으로 만들어요');
  expect(texts()).toContain('2회 · 15 km');
  await press('Nike Run Club');
  expect(texts()).toContain('Nike Run Club 기록으로 만들어요');
  await press('이 기록으로 리캡 만들기');
  expect(onPick.mock.calls[0][0].runs.map((r: { id: string }) => r.id)).toEqual(['r3']);
});
