import { act, createElement } from 'react';
import { Text } from 'react-native';
import { create, type ReactTestRenderer } from 'react-test-renderer';

import { buildRecap } from '@/lib/recap';
import type { CardKey } from '@/lib/recap-format';
import { SAMPLE_RECAP, SAMPLE_RUNS } from '@/lib/recap-sample';

import { StoryCard, StoryFrame, type RecapScene } from './recap-story';

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let renderer: ReactTestRenderer;
afterEach(async () => { await act(async () => renderer?.unmount()); });
const texts = () => renderer.root.findAllByType(Text).map(t => [t.props.children].flat(3).join('')).join('\n');
const CARDS: CardKey[] = ['total', 'month', 'when', 'metaphor', 'route', 'type', 'summary'];
const sample: RecapScene = { recap: SAMPLE_RECAP, sample: true, chosen: SAMPLE_RUNS[0], pick: 'longest', single: false, points: null, noRoute: false, showRoute: true };

it.each(CARDS)('공유 이미지 %s 카드에는 카드 번호와 아래 가운데 앱 이름이 남는다(PRD)', async card => {
  await act(async () => { renderer = create(createElement(StoryCard, { scene: sample, card, index: CARDS.indexOf(card), total: 7, width: 270 })); });
  const all = texts();
  expect(all).toContain('Runary');
  expect(all).toContain(`예시 · 2026 RECAP · ${CARDS.indexOf(card) + 1}/7`);
  expect(all).not.toContain('러닝 리캡 · 러너리');
  expect(all).not.toMatch(/\d\d\.\d\d 기준/);
});

it('경로 없는 카드 5 공유 이미지는 달력과 실내 러닝 횟수(E3)', async () => {
  const runs = [{ id: 'a', date: new Date(2026, 1, 3, 7).toISOString(), distanceMeters: 5000, durationSeconds: 1800, isIndoor: true }];
  const recap = buildRecap([...runs, { ...runs[0], id: 'b', date: new Date(2026, 2, 3, 7).toISOString() }], 2026, new Date(2026, 11, 26))!;
  const scene: RecapScene = { recap, sample: false, chosen: runs[0], pick: 'longest', single: false, points: [], noRoute: true, showRoute: true };
  await act(async () => { renderer = create(createElement(StoryCard, { scene, card: 'route', index: 2, total: 5, width: 270 })); });
  expect(texts()).toContain('2026년에 2일을 달렸어요.');
  expect(texts()).toContain('2회');
});

it('거리가 빠진 기록이 있으면 공유 이미지에도 집계 건수를 남긴다(FRD §2)', async () => {
  const runs = [
    { id: 'a', date: new Date(2026, 1, 3, 7).toISOString(), distanceMeters: 5000, durationSeconds: 1800, isIndoor: false },
    { id: 'b', date: new Date(2026, 2, 3, 7).toISOString(), distanceMeters: null, durationSeconds: 1800, isIndoor: true },
  ];
  const recap = buildRecap(runs, 2026, new Date(2026, 11, 26))!;
  await act(async () => { renderer = create(createElement(StoryCard, { scene: { ...sample, recap, sample: false }, card: 'total', index: 0, total: 5, width: 270 })); });
  expect(texts()).toContain('거리는 1회 기준');
});

it('밖으로 나가는 그림은 9:16 액자 안에 카드를 88% 크기로 담는다', async () => {
  await act(async () => { renderer = create(createElement(StoryFrame, { scene: sample, card: 'total', index: 0, total: 7, width: 360 })); });
  const [frame] = renderer.root.findAll(n => n.props.collapsable === false);
  expect(frame.props.style).toMatchObject({ width: 360, height: 640 });
  expect(texts()).toContain('예시 · 2026 RECAP · 1/7');
});
