// FRD route-rendering §6-2 불빛 러너. 미리보기(route-preview.tsx)·썸네일과
// Swift 렌더러(modules/route-renderer/ios/PresetSpecs.swift)가 같은 이름, 같은 값을 쓴다(preset-spec-parity.test.ts).
// 수치는 1080×1920 캔버스 기준. 디자인 근거는 docs/product/features/light-runner-refinement.md.
export const LIGHT_RUNNER = {
  /** 최근 잔광(혜성 꼬리) 길이. 경로 길이와 상관없이 같은 크기로 따라가게 픽셀로 고정한다(경로 크기 1배 기준, 경로 크기는 따른다). */
  hotTrailPx: 260,
  /** 혜성 꼬리를 나눠 그리는 조각 수. 뒤 끝에서 머리 쪽으로 굵고 밝아진다. */
  cometSegments: 6,
  cometWidthTail: 4,
  cometWidthHead: 12,
  cometOpacityTail: 0.3,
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

/**
 * 혜성 꼬리의 index번째 조각(0이 뒤 끝)이 차지하는 거리 구간과 굵기, 불투명도.
 * 거리는 캔버스 픽셀이고 머리 위치(headDistance)에서 hotTrailPx만큼 뒤까지다.
 */
export function cometSegment(index: number, headDistance: number) {
  'worklet';
  const n = LIGHT_RUNNER.cometSegments;
  const a = index / n;
  const b = (index + 1) / n;
  const length = LIGHT_RUNNER.hotTrailPx;
  return {
    start: Math.max(0, headDistance - length * (1 - a)),
    end: Math.max(0, headDistance - length * (1 - b)),
    width: LIGHT_RUNNER.cometWidthTail + (LIGHT_RUNNER.cometWidthHead - LIGHT_RUNNER.cometWidthTail) * b,
    opacity: LIGHT_RUNNER.cometOpacityTail + (1 - LIGHT_RUNNER.cometOpacityTail) * b,
  };
}

/** '#RRGGBB'에 불투명도(0~1)를 붙여 '#RRGGBBAA'로 만든다. */
export function withAlpha(hex: string, alpha: number) {
  const a = Math.round(Math.min(1, Math.max(0, alpha)) * 255).toString(16).padStart(2, '0').toUpperCase();
  return `${hex.slice(0, 7)}${a}`;
}
