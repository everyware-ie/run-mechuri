// FRD route-rendering §6-2 불빛 러너. 미리보기(route-preview.tsx)·썸네일과
// Swift 렌더러(modules/route-renderer/ios/PresetSpecs.swift)가 같은 이름, 같은 값을 쓴다(preset-spec-parity.test.ts).
// 수치는 1080×1920 캔버스 기준. 디자인 근거는 docs/product/features/light-runner-refinement.md.
export const LIGHT_RUNNER = {
  /**
   * 최근 잔광(혜성 꼬리) 길이. 시안처럼 경로 길이의 16%이고, 너무 짧거나 긴 경로에서만 범위 안으로 둔다
   * (경로 크기 1배 기준 px, 경로 크기는 따른다). 2026-12-01 시안과 맞춤. 이전에는 260px 고정이었다.
   */
  hotTrailRatio: 0.16,
  hotTrailMinPx: 200,
  hotTrailMaxPx: 600,
  /**
   * 혜성 꼬리를 나눠 그리는 조각 수. 뒤 끝에서 머리 쪽으로 굵고 밝아진다.
   * 뒤 끝은 지나온 길과 같은 굵기, 밝기, 빛에서 시작해 이음매 없이 이어진다(2026-12-01, 꼬리가 중간에 끊겨 보인다는 의견).
   */
  cometSegments: 14,
  /** 시안처럼 4.4에서 10.4로 굵어지되, 지나온 길 굵기(trailWidth)보다 가늘어지지 않는다. */
  cometWidthTail: 4.4,
  cometWidthHead: 10.4,
  cometOpacityTail: 0.6,
  /**
   * 혜성 꼬리 조각마다 까는 빛의 기준 굵기와 세기. 머리 쪽으로 굵고 진해진다.
   * 시안은 지나온 길의 빛(0.5) 위에 꼬리 빛(0.25 → 0.9)을 겹친다. 앱은 겹치지 않고 이어 그려서 그 합을 쓴다(머리 쪽 1.4).
   */
  cometGlowWidthTail: 6,
  cometGlowWidthHead: 10,
  cometGlowStrengthTail: 0.5,
  cometGlowStrengthHead: 1.4,
  /** 지나온 길: 가는 중심 선과 옅은 빛. 혜성 꼬리만 밝고 지나온 길은 은은하게 남는다(시안 2026-12-01). */
  trailWidth: 6,
  trailOpacity: 0.6,
  trailGlowStrength: 0.5,
  /** 마무리에서 밝아진 선. */
  finishWidth: 9.2,
  finishOpacity: 0.96,
  finishGlowWidth: 8.8,
  finishGlowStrength: 1.15,
  /**
   * 빛 세 겹. 기준 굵기의 배수와 불투명도. 바깥 겹부터. 세기를 곱한다.
   * 시안은 가산 합성이지만 밝은 배경에서는 빛이 사라져 보통 합성으로 그린다(2026-12-01).
   * 어두운 배경에서는 두 방식이 거의 같고, 밝은 배경에서는 선 둘레에 빛 색이 옅게 번진다.
   */
  glowWideScale: 6.5,
  glowWideOpacity: 0.045,
  glowMidScale: 3.6,
  glowMidOpacity: 0.09,
  glowNearScale: 2,
  glowNearOpacity: 0.2,
  /** 테두리 없는 머리 빛 번짐의 반지름. */
  headRadius: 36,
  /** 마무리에서 거꾸로 훑는 빛의 앞장선 번짐 반지름. */
  sweepHeadRadius: 28,
  /** 끝점에 닿은 뒤 빛이 경로를 거꾸로 훑는 시간. */
  sweepSeconds: 0.9,
  /** 끝점의 빛 고리가 퍼지며 사라지는 시간과 크기. */
  ringSeconds: 0.8,
  ringRadiusFrom: 24,
  ringRadiusTo: 216,
  ringWidth: 6.4,
  ringOpacity: 0.6,
  /** 마무리 뒤 끝점에 남는 작은 점. */
  endDotRadius: 10.4,
} as const;

/**
 * 빛 세 겹의 굵기와 불투명도. width는 기준 굵기, strength는 세기(불투명도에 곱함).
 * 시안의 glow(): 같은 선을 굵기만 바꿔 세 번 그린다.
 */
export function glowLayers(width: number, strength: number) {
  'worklet';
  const L = LIGHT_RUNNER;
  return [
    { width: width * L.glowWideScale, opacity: Math.min(1, L.glowWideOpacity * strength) },
    { width: width * L.glowMidScale, opacity: Math.min(1, L.glowMidOpacity * strength) },
    { width: width * L.glowNearScale, opacity: Math.min(1, L.glowNearOpacity * strength) },
  ];
}

export function easeOutCubic(t: number) {
  'worklet';
  const x = Math.min(1, Math.max(0, t));
  return 1 - Math.pow(1 - x, 3);
}

/**
 * 완주 뒤 경과 시간(초)으로 마무리 상태를 계산한다.
 * front: 밝아진 구간의 시작(경로 비율). 1이면 아직 밝아지지 않았고 0이면 전체가 밝다.
 * ring: 빛 고리 진행(0~1). 1이면 고리는 사라졌다.
 */
export function lightRunnerEnding(holdSeconds: number) {
  'worklet';
  const hold = Math.max(0, holdSeconds);
  return {
    front: 1 - easeOutCubic(hold / LIGHT_RUNNER.sweepSeconds),
    ring: Math.min(1, hold / LIGHT_RUNNER.ringSeconds),
  };
}

/** 빛 고리의 반지름과 불투명도. */
export function lightRunnerRing(ring: number) {
  'worklet';
  const k = Math.min(1, Math.max(0, ring));
  return {
    radius: LIGHT_RUNNER.ringRadiusFrom + (LIGHT_RUNNER.ringRadiusTo - LIGHT_RUNNER.ringRadiusFrom) * easeOutCubic(k),
    opacity: k >= 1 ? 0 : LIGHT_RUNNER.ringOpacity * (1 - k),
  };
}

/** 혜성 꼬리 길이(캔버스 px). totalDistance는 경로 전체 길이. */
export function cometLength(totalDistance: number) {
  'worklet';
  const L = LIGHT_RUNNER;
  return Math.min(L.hotTrailMaxPx, Math.max(L.hotTrailMinPx, L.hotTrailRatio * totalDistance));
}

/**
 * 혜성 꼬리의 index번째 조각(0이 뒤 끝)이 차지하는 거리 구간과 굵기, 불투명도.
 * 거리는 캔버스 픽셀이고 머리 위치(headDistance)에서 length만큼 뒤까지다.
 */
export function cometSegment(index: number, headDistance: number, length: number) {
  'worklet';
  const n = LIGHT_RUNNER.cometSegments;
  const a = index / n;
  const b = (index + 1) / n;
  return {
    start: Math.max(0, headDistance - length * (1 - a)),
    end: Math.max(0, headDistance - length * (1 - b)),
    width: Math.max(LIGHT_RUNNER.trailWidth, LIGHT_RUNNER.cometWidthTail + (LIGHT_RUNNER.cometWidthHead - LIGHT_RUNNER.cometWidthTail) * b),
    opacity: LIGHT_RUNNER.cometOpacityTail + (1 - LIGHT_RUNNER.cometOpacityTail) * b,
    glowWidth: LIGHT_RUNNER.cometGlowWidthTail + (LIGHT_RUNNER.cometGlowWidthHead - LIGHT_RUNNER.cometGlowWidthTail) * b,
    glowStrength: LIGHT_RUNNER.cometGlowStrengthTail + (LIGHT_RUNNER.cometGlowStrengthHead - LIGHT_RUNNER.cometGlowStrengthTail) * b,
  };
}

/** '#RRGGBB'에 불투명도(0~1)를 붙여 '#RRGGBBAA'로 만든다. */
export function withAlpha(hex: string, alpha: number) {
  const a = Math.round(Math.min(1, Math.max(0, alpha)) * 255).toString(16).padStart(2, '0').toUpperCase();
  return `${hex.slice(0, 7)}${a}`;
}
