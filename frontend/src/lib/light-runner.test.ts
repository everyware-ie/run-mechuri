import { cometLayer, cometLength, cometSegment, easeOutCubic, glowLayers, LIGHT_RUNNER, lightRunnerEnding, lightRunnerRing, withAlpha } from './light-runner';

describe('light-runner', () => {
  it('완주 순간에는 아직 밝아지지 않았고 훑기가 끝나면 전체가 밝다', () => {
    expect(lightRunnerEnding(0).front).toBe(1);
    expect(lightRunnerEnding(LIGHT_RUNNER.sweepSeconds).front).toBe(0);
    expect(lightRunnerEnding(3).front).toBe(0);
    expect(lightRunnerEnding(-1).front).toBe(1);
  });

  it('훑기는 처음에 빠르고 끝에서 느려진다', () => {
    const early = 1 - lightRunnerEnding(LIGHT_RUNNER.sweepSeconds * 0.25).front;
    const late = 1 - lightRunnerEnding(LIGHT_RUNNER.sweepSeconds * 0.75).front;
    expect(early).toBeGreaterThan(0.25);
    expect(late).toBeLessThan(1);
    expect(late).toBeGreaterThan(early);
  });

  it('빛 고리는 퍼지며 사라지고 끝나면 보이지 않는다', () => {
    const start = lightRunnerRing(lightRunnerEnding(0).ring);
    const end = lightRunnerRing(lightRunnerEnding(LIGHT_RUNNER.ringSeconds).ring);
    expect(start.radius).toBe(LIGHT_RUNNER.ringRadiusFrom);
    expect(start.opacity).toBeCloseTo(LIGHT_RUNNER.ringOpacity);
    expect(end.radius).toBe(LIGHT_RUNNER.ringRadiusTo);
    expect(end.opacity).toBe(0);
  });

  it('혜성 꼬리 조각은 머리까지 빈틈없이 이어지고 머리 쪽이 굵고 밝다', () => {
    const head = 1000;
    const parts = Array.from({ length: LIGHT_RUNNER.cometSegments }, (_, i) => cometSegment(i, head, 260));
    expect(parts[0].start).toBe(head - 260);
    expect(parts.at(-1)?.end).toBe(head);
    parts.slice(1).forEach((part, i) => {
      expect(part.start).toBeCloseTo(parts[i].end);
      expect(part.width).toBeGreaterThanOrEqual(parts[i].width);
      expect(part.opacity).toBeGreaterThan(parts[i].opacity);
    });
    expect(parts.at(-1)?.width).toBe(LIGHT_RUNNER.cometWidthHead);
    expect(parts.at(-1)?.opacity).toBe(1);
  });

  it('빛은 굵기만 다른 세 겹이고 바깥 겹일수록 넓고 옅다', () => {
    const layers = glowLayers(LIGHT_RUNNER.trailWidth, LIGHT_RUNNER.trailGlowStrength);
    expect(layers.map(l => l.width)).toEqual([39, 21.6, 12]);
    expect(layers[0].opacity).toBeLessThan(layers[1].opacity);
    expect(layers[1].opacity).toBeLessThan(layers[2].opacity);
    expect(layers[2].opacity).toBeCloseTo(0.1);
    expect(glowLayers(10, 100).every(l => l.opacity <= 1)).toBe(true);
  });

  it('혜성 꼬리의 빛도 머리 쪽으로 굵고 진해진다', () => {
    const parts = Array.from({ length: LIGHT_RUNNER.cometSegments }, (_, i) => cometSegment(i, 1000, 260));
    parts.slice(1).forEach((part, i) => {
      expect(part.glowWidth).toBeGreaterThan(parts[i].glowWidth);
      expect(part.glowStrength).toBeGreaterThan(parts[i].glowStrength);
    });
    expect(parts.at(-1)?.glowStrength).toBeCloseTo(LIGHT_RUNNER.cometGlowStrengthHead);
  });

  it('꼬리 길이는 경로 길이의 16%이고 범위를 넘지 않는다', () => {
    expect(cometLength(2000)).toBeCloseTo(320);
    expect(cometLength(100)).toBe(LIGHT_RUNNER.hotTrailMinPx);
    expect(cometLength(100000)).toBe(LIGHT_RUNNER.hotTrailMaxPx);
  });

  it('혜성 꼬리는 지나온 길보다 가늘어지지 않는다', () => {
    expect(cometSegment(0, 1000, 260).width).toBe(LIGHT_RUNNER.trailWidth);
  });

  it('출발 직후에는 꼬리가 경로 시작보다 앞으로 나가지 않는다', () => {
    const part = cometSegment(0, 50, 260);
    expect(part.start).toBe(0);
    expect(part.end).toBe(0);
  });

  it('혜성 꼬리 겹은 머리까지 이어지고 지나온 길 위에 쌓으면 시안의 중심 선 밝기가 된다', () => {
    const n = LIGHT_RUNNER.cometSegments;
    const layers = Array.from({ length: n }, (_, i) => cometLayer(i, 1000, 260));
    const parts = Array.from({ length: n }, (_, i) => cometSegment(i, 1000, 260));
    let clear = 1 - LIGHT_RUNNER.trailOpacity;
    layers.forEach((layer, i) => {
      expect(layer.start).toBe(parts[i].start);
      expect(layer.end).toBe(1000);
      expect(layer.width).toBe(parts[i].width);
      clear *= 1 - layer.opacity;
      // 시안: 지나온 길(0.6) 위에 조각 선(0.25 → 1)을 얹는다.
      expect(1 - clear).toBeCloseTo(1 - (1 - LIGHT_RUNNER.trailOpacity) * (1 - parts[i].opacity));
    });
    expect(1 - clear).toBeCloseTo(1);
  });

  it('혜성 꼬리 빛은 시안처럼 둥근 끝끼리 겹쳐 더해진 세기가 된다', () => {
    // 시안 예시 경로(1080 폭)의 꼬리 길이. 조각 안 여러 점에서 시안이 더하는 빛을 직접 세어 비교한다.
    const length = 322.58, n = LIGHT_RUNNER.cometSegments, seg = length / n;
    const scales = [LIGHT_RUNNER.glowWideScale, LIGHT_RUNNER.glowMidScale, LIGHT_RUNNER.glowNearScale];
    const base = [LIGHT_RUNNER.glowWideOpacity, LIGHT_RUNNER.glowMidOpacity, LIGHT_RUNNER.glowNearOpacity];
    const parts = Array.from({ length: n }, (_, i) => cometSegment(i, length, length));
    const mockup = (m: number, j: number) => {
      let total = 0;
      for (let t = 0; t < 200; t++) {
        const x = (j + (t + 0.5) / 200) * seg;
        let sum = LIGHT_RUNNER.trailGlowStrength;
        parts.forEach((p, i) => { const r = scales[m] * p.glowWidth / 2; if (x >= i * seg - r && x <= (i + 1) * seg + r) sum += p.glowStrength; });
        total += Math.min(0.95, base[m] * sum);
      }
      return total / 200;
    };
    const layers = Array.from({ length: n }, (_, i) => cometLayer(i, length, length));
    // 보통 합성으로 쌓은 결과: 넓은 겹만 닿는 곳, 중간 겹까지, 세 겹 모두 닿는 곳의 투과율.
    let wide = 1 - base[0] * LIGHT_RUNNER.trailGlowStrength;
    let mid = 1 - base[1] * LIGHT_RUNNER.trailGlowStrength;
    let near = 1 - base[2] * LIGHT_RUNNER.trailGlowStrength;
    layers.forEach((layer, j) => {
      wide *= 1 - layer.glowOpacities[0]; mid *= 1 - layer.glowOpacities[1]; near *= 1 - layer.glowOpacities[2];
      if (j >= n - 2) return; // 머리 바로 뒤 두 조각은 앞 조각이 없어 시안의 빛이 줄어든다. 앱은 앞 값에 머물고 머리 빛이 덮는다.
      expect(1 - wide).toBeCloseTo(mockup(0, j), 2);
      expect(1 - wide * mid).toBeCloseTo(mockup(0, j) + mockup(1, j), 2);
      expect(1 - wide * mid * near).toBeCloseTo(mockup(0, j) + mockup(1, j) + mockup(2, j), 2);
    });
  });

  it('혜성 꼬리 빛은 적힌 세기보다 세다(시안의 겹침)', () => {
    const layers = Array.from({ length: LIGHT_RUNNER.cometSegments }, (_, i) => cometLayer(i, 322.58, 322.58));
    let wide = 1 - LIGHT_RUNNER.glowWideOpacity * LIGHT_RUNNER.trailGlowStrength;
    layers.slice(0, 7).forEach(layer => { wide *= 1 - layer.glowOpacities[0]; });
    const nominal = LIGHT_RUNNER.glowWideOpacity * (LIGHT_RUNNER.trailGlowStrength + cometSegment(6, 0, 1).glowStrength);
    expect(1 - wide).toBeGreaterThan(nominal * 1.8);
  });

  it('혜성 꼬리 빛 굵기는 바로 앞 조각을 따르고, 선 두께가 굵으면 빛이 더 번진다', () => {
    expect(cometLayer(0, 1000, 260).glowWidth).toBe(cometSegment(1, 1000, 260).glowWidth);
    expect(cometLayer(13, 1000, 260).glowWidth).toBe(LIGHT_RUNNER.cometGlowWidthHead);
    // Swift(PresetSpecChecks)와 같은 기준값
    const ref = cometLayer(7, 1000, 322.58);
    expect(ref.opacity).toBeCloseTo(0.142857, 5);
    expect(ref.glowOpacities[0]).toBeCloseTo(0.010392, 5);
    expect(ref.glowOpacities[2]).toBeCloseTo(0.063009, 5);
    expect(cometLayer(7, 1000, 322.58, 1.5).glowOpacities[0]).toBeCloseTo(0.015135, 5);
  });

  it('easeOutCubic은 0~1 밖의 값을 잘라낸다', () => {
    expect(easeOutCubic(-1)).toBe(0);
    expect(easeOutCubic(2)).toBe(1);
  });

  it('HEX에 불투명도를 붙인다', () => {
    expect(withAlpha('#FF5A2B', 0.45)).toBe('#FF5A2B73');
    expect(withAlpha('#FFF3EC', 0)).toBe('#FFF3EC00');
    expect(withAlpha('#FFF3EC', 1)).toBe('#FFF3ECFF');
  });
});
