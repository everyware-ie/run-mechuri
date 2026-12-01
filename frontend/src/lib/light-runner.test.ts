import { cometLength, cometSegment, easeOutCubic, glowLayers, LIGHT_RUNNER, lightRunnerEnding, lightRunnerRing, withAlpha } from './light-runner';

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
