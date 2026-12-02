import { CANDIDATE_PRESETS, examplePaceCurve, isCandidatePreset, PACE_CURVE_STEPS, paceCurveFromTimeline } from './preset-candidates';

describe('preset-candidates', () => {
  it('시안의 "더 해 본 시안" 아홉 가지만 후보로 본다', () => {
    expect(CANDIDATE_PRESETS.map(p => p.id)).toEqual(['spark-particles', 'footprint-glow', 'pace-width', 'sparkle-cursor', 'pixel-line',
      'runway-lights', 'quail-runner', 'neon-joints', 'neon-alternate']);
    expect(isCandidatePreset('pixel-line')).toBe(true);
    expect(isCandidatePreset('light-runner')).toBe(false);
  });

  it('예시 속도는 0~1이고 경로 전체를 덮는다', () => {
    const curve = examplePaceCurve();
    expect(curve).toHaveLength(PACE_CURVE_STEPS + 1);
    expect(Math.min(...curve)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...curve)).toBeLessThanOrEqual(1);
    expect(Math.max(...curve) - Math.min(...curve)).toBeGreaterThan(0.5);
  });

  it('느린 곳은 1 쪽, 빠른 곳은 0 쪽이고 몇 곳의 튀는 값에 끌려가지 않는다', () => {
    const timeline = [...Array(20).fill(300), ...Array(20).fill(400), 1200];
    const curve = paceCurveFromTimeline(timeline);
    expect(curve[0]).toBe(0);
    expect(curve[25]).toBe(1);
    expect(curve.at(-1)).toBe(1);
  });

  it('페이스가 일정하거나 없으면 가운데 굵기로 둔다', () => {
    expect(paceCurveFromTimeline(Array(10).fill(360))).toEqual(Array(10).fill(0.5));
    expect(paceCurveFromTimeline([])).toEqual([]);
  });
});
