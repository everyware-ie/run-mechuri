import { cumulativeCanvasDistances, pointAtDistance, projectPoints } from './route-projection';
import { runnerLightColors } from './editor-style';
import { lightingDistanceMeters, lightingSegments, SEGMENT_LIGHT, segmentHeadTipLayer, segmentLabel, segmentLightColors, segmentLightingState, segmentMarkerSize } from './segment-lighting';

const points = [{ latitude: 37, longitude: 127 }, { latitude: 37.001, longitude: 127.001 }];

describe('구간 점등은 화면 픽셀이 아닌 기록 거리 기준', () => {
  test.each([
    [1947, [500, 1000, 1500, 1947]],
    [3000, [500, 1000, 1500, 2000, 2500, 3000]],
    [6010, [1000, 2000, 3000, 4000, 5000, 6000, 6010]],
    [16000, [2000, 4000, 6000, 8000, 10000, 12000, 14000, 16000]],
    [20000, [5000, 10000, 15000, 20000]],
  ])('%im 기록의 마지막 잔여 구간까지 표시', (meters, ends) => {
    const bounds = lightingSegments(meters);
    expect(bounds.map(bound => bound.endMeters)).toEqual(ends);
    expect(bounds[0].startFraction).toBe(0);
    expect(bounds.at(-1)?.endFraction).toBe(1);
    bounds.slice(1).forEach((bound, i) => expect(bound.startFraction).toBe(bounds[i].endFraction));
  });

  it('12개를 넘는 긴 기록도 끝까지 점등', () => {
    const bounds = lightingSegments(70000);
    expect(bounds).toHaveLength(14);
    expect(bounds.at(-1)?.endMeters).toBe(70000);
  });

  it('같은 기록을 확대하거나 회전해도 구간 비율과 수가 동일', () => {
    const meters = lightingDistanceMeters(6010, points);
    const bounds = lightingSegments(meters);
    const projected = projectPoints(points);
    for (const scale of [0.5, 1, 2]) {
      const canvas = projected.map(p => ({ x: -p.y * scale, y: p.x * scale }));
      const cumulative = cumulativeCanvasDistances(canvas);
      const total = cumulative.at(-1)!;
      const marker = pointAtDistance(bounds[0].endFraction * total, canvas, cumulative)!;
      expect(marker.x).toBeCloseTo(canvas[0].x + (canvas[1].x - canvas[0].x) * 1000 / 6010);
      expect(marker.y).toBeCloseTo(canvas[0].y + (canvas[1].y - canvas[0].y) * 1000 / 6010);
      expect(bounds).toHaveLength(7);
    }
  });

  it('총 거리 누락은 GPS 미터로 대체하고 비정상 기록은 점을 만들지 않음', () => {
    for (const invalid of [undefined, 0, -1, NaN, Infinity]) {
      const fallback = lightingDistanceMeters(invalid, points);
      expect(fallback).toBeGreaterThan(100);
      expect(fallback).toBeLessThan(200);
    }
    for (const invalid of [0, -1, NaN, Infinity]) expect(lightingSegments(invalid)).toEqual([]);
    expect(lightingDistanceMeters(undefined, [])).toBe(0);
  });
});

describe('구간 점등 연출(2026-11-30 개정)', () => {
  test('따뜻한 흰색은 연한 살구색 빛, 다른 색은 고른 파스텔 그대로 번진다', () => {
    expect(segmentLightColors('#FFF3EC')).toEqual({ glow: SEGMENT_LIGHT.warmGlow, core: '#FFF3EC' });
    expect(segmentLightColors('#8EF0CE')).toEqual({ glow: '#8EF0CE', core: runnerLightColors('#8EF0CE').core });
  });

  test.each([[500, '0.5 km'], [1000, '1 km'], [1500, '1.5 km'], [6000, '6 km'], [10000, '10 km']])('%im 경계는 %s', (meters, label) => {
    expect(segmentLabel(meters)).toBe(label);
  });

  test('켜지기 전에는 흐리고, 켜진 순간 번졌다가 가라앉는다', () => {
    expect(segmentLightingState(-0.1, -1)).toMatchObject({ lit: false, on: 0, pop: 1, big: false });
    const now = segmentLightingState(0, -1);
    expect(now.on).toBe(0);
    expect(now.glow).toBeCloseTo(1 + SEGMENT_LIGHT.flashBoost);
    const later = segmentLightingState(2, -1);
    expect(later).toMatchObject({ on: 1, glow: 1, pop: 1, big: false });
  });

  test('경계 점은 잠깐 커졌다 돌아오고 km 글자는 잠깐 크게 떴다가 작아진다', () => {
    expect(segmentLightingState(SEGMENT_LIGHT.popSeconds / 2, -1).pop).toBeCloseTo(1 + SEGMENT_LIGHT.popBoost);
    expect(segmentLightingState(SEGMENT_LIGHT.popSeconds, -1).pop).toBe(1);
    expect(segmentLightingState(1, -1).big).toBe(true);
    expect(segmentLightingState(SEGMENT_LIGHT.labelBigSeconds, -1).big).toBe(false);
  });

  test('완주하면 켜진 구간 전체가 한 번 더 밝아졌다가 돌아온다', () => {
    expect(segmentLightingState(5, 0).glow).toBeCloseTo(1 + SEGMENT_LIGHT.pulseBoost);
    expect(segmentLightingState(5, SEGMENT_LIGHT.pulseSeconds).glow).toBe(1);
  });

  test('경계 점 크기는 선 두께를 따라 완만하게 커진다', () => {
    const base = segmentMarkerSize(1), thick = segmentMarkerSize(4);
    expect(thick.coreRadius).toBe(base.coreRadius * 2);
    expect(base.finishCoreRadius).toBeGreaterThan(base.coreRadius);
  });

  it('머리 끝 겹은 머리까지 이어지고 쌓으면 조각마다 시안의 밝기가 된다', () => {
    const n = SEGMENT_LIGHT.headTipParts;
    let clear = 1;
    for (let i = 0; i < n; i++) {
      const layer = segmentHeadTipLayer(i);
      expect(layer.back).toBeCloseTo(SEGMENT_LIGHT.headTipPx * (1 - i / n));
      clear *= 1 - layer.opacity;
      expect(1 - clear).toBeCloseTo(0.5 + 0.45 * (i + 1) / n);
    }
    expect(segmentHeadTipLayer(n - 1).width).toBeCloseTo(SEGMENT_LIGHT.headTipWidth * 1.35);
  });
});
