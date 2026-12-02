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
   * 혜성 꼬리를 나눠 계산하는 조각 수. 시안의 조각 14개와 같다. 그릴 때는 조각마다 머리까지 겹쳐 쌓는다(cometLayer).
   */
  cometSegments: 14,
  /** 조각의 중심 선. 시안처럼 굵기 4.4 → 10.4, 불투명도 0.25 → 1이고 지나온 길(굵기 6, 0.6) 위에 겹친다. */
  cometWidthTail: 4.4,
  cometWidthHead: 10.4,
  cometOpacityTail: 0.25,
  /** 조각의 빛. 시안처럼 기준 굵기 4.4 → 10, 세기 0.25 → 0.9이고 지나온 길의 빛(0.5) 위에 겹친다. */
  cometGlowWidthTail: 4.4,
  cometGlowWidthHead: 10,
  cometGlowStrengthTail: 0.25,
  cometGlowStrengthHead: 0.9,
  /**
   * 혜성 꼬리 중심 선에 가산 합성으로 한 번 더 얹는 주변 빛의 세기. 시안은 빛이 선 위에 더해져 선이 붉은 흰빛이 된다.
   * 선 굵기(trailWidth)로만 그려서 밝은 배경에는 번지지 않는다(2026-12-02).
   */
  cometCoreTint: 0.12,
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
 * 혜성 꼬리의 index번째 조각(0이 뒤 끝). 시안의 조각 하나와 같다: 거리 구간, 중심 선의 굵기와 불투명도, 빛의 굵기와 세기.
 * 거리는 캔버스 픽셀이고 머리 위치(headDistance)에서 length만큼 뒤까지다. 굵기는 지나온 길보다 가늘어지지 않는다.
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

/** 불투명도 from인 곳에 한 겹을 얹어 to가 되게 하는 그 겹의 불투명도. */
export function stackedAlpha(from: number, to: number) {
  'worklet';
  return from >= 1 ? 0 : Math.max(0, 1 - (1 - to) / (1 - from));
}

/** 지나온 길 위에 index번째 조각의 중심 선을 얹은 불투명도(시안과 같은 결과). */
function cometCoreOpacity(index: number) {
  'worklet';
  return 1 - (1 - LIGHT_RUNNER.trailOpacity) * (1 - cometSegment(index, 0, 1).opacity);
}

/**
 * 혜성 꼬리 빛 세 겹(넓은, 중간, 가까운)의 조각마다 쌓을 불투명도.
 * 시안은 조각 끝이 둥글어서 빛이 이웃 조각 자리까지 번지고, 가산 합성이라 겹친 만큼 더해진다. 그래서 실제 빛이 적힌 세기의 2~3배다.
 * 조각마다 그 자리에 닿는 모든 조각의 빛(둥근 끝 포함)을 더해 목표로 삼고, 보통 합성으로 쌓아도 그 합이 되도록 불투명도를 나눈다.
 * 겹끼리도 넓은 겹 위에 중간, 가까운 겹이 더해지는 만큼을 맞춘다(2026-12-02, 시안과 맞대어 꼬리 빛이 절반쯤이던 것을 고침).
 */
function cometGlowStack(length: number, widthScale: number) {
  'worklet';
  const L = LIGHT_RUNNER;
  const n = L.cometSegments;
  const seg = length / n;
  const scales = [L.glowWideScale, L.glowMidScale, L.glowNearScale];
  const opacities = [L.glowWideOpacity, L.glowMidOpacity, L.glowNearOpacity];
  const pieces: { d0: number; d1: number; width: number; strength: number }[] = [];
  for (let i = 0; i < n; i++) {
    const part = cometSegment(i, length, length);
    pieces.push({ d0: i * seg, d1: (i + 1) * seg, width: part.glowWidth * widthScale, strength: part.glowStrength });
  }
  // 겹마다 지나온 길의 빛에서 시작해 조각들이 더해진 불투명도(가산 합).
  const target = (m: number, j: number) => {
    let sum = L.trailGlowStrength;
    for (const p of pieces) {
      const reach = scales[m] * p.width / 2;
      const overlap = Math.min(pieces[j].d1, p.d1 + reach) - Math.max(pieces[j].d0, p.d0 - reach);
      if (overlap > 0) sum += p.strength * overlap / seg;
    }
    return Math.min(0.95, opacities[m] * sum);
  };
  // 넓은 겹만 닿는 곳, 중간 겹까지 닿는 곳, 셋 다 닿는 곳의 투과율 비. 0번 앞은 지나온 길의 빛 그대로다.
  const ratio = (j: number) => {
    const wide = 1 - target(0, j);
    const mid = 1 - target(0, j) - target(1, j);
    const near = Math.max(0.02, mid - target(2, j));
    return [wide, mid / wide, near / mid];
  };
  // 머리 바로 뒤에서는 앞 조각이 없어 시안의 빛이 살짝 줄어든다. 쌓기는 줄일 수 없으니 그 자리는 앞 값에 머물고,
  // 다음 겹은 실제로 쌓인 값에서 이어 계산한다.
  const result: number[][] = [];
  let built = opacities.map(o => 1 - o * L.trailGlowStrength);
  for (let j = 0; j < n; j++) {
    const now = ratio(j);
    const layer = now.map((r, m) => Math.max(0, 1 - r / built[m]));
    result.push(layer);
    built = built.map((b, m) => b * (1 - layer[m]));
  }
  return result;
}

/**
 * 혜성 꼬리의 index번째 겹. 조각을 끝과 끝으로 잇지 않고 index번째 조각의 시작에서 머리까지를 한 선으로 그려 겹쳐 쌓는다.
 * 조각을 이으면 굽은 길에서 이음매 바깥은 벌어지고 안쪽은 겹쳐 꼬리에 금이 가 보였다(2026-12-02 현수 의견).
 * 지나온 길이 머리까지 깔린 위에 0번부터 쌓으면 index번째 조각 자리의 밝기와 빛이 시안과 같아진다.
 * 빛 굵기는 바로 앞 조각을 따른다. 시안은 앞 조각의 둥근 끝이 뒤 조각 자리까지 넓게 번지기 때문이다.
 * glowOpacities는 빛 세 겹(glowLayers 순서) 각각의 불투명도다. 빛은 모두 먼저 깔고 중심 선은 그 위에 그린다.
 * widthScale은 선 두께 비율. 빛이 이웃 조각까지 번지는 정도가 굵기에 따라 달라진다.
 */
export function cometLayer(index: number, headDistance: number, length: number, widthScale = 1) {
  'worklet';
  const L = LIGHT_RUNNER;
  const part = cometSegment(index, headDistance, length);
  const ahead = cometSegment(Math.min(L.cometSegments - 1, index + 1), headDistance, length);
  return {
    start: part.start,
    end: Math.max(0, headDistance),
    width: part.width,
    opacity: stackedAlpha(index > 0 ? cometCoreOpacity(index - 1) : L.trailOpacity, cometCoreOpacity(index)),
    glowWidth: ahead.glowWidth,
    glowOpacities: cometGlowStack(length, widthScale)[index],
  };
}

/** '#RRGGBB'에 불투명도(0~1)를 붙여 '#RRGGBBAA'로 만든다. */
export function withAlpha(hex: string, alpha: number) {
  const a = Math.round(Math.min(1, Math.max(0, alpha)) * 255).toString(16).padStart(2, '0').toUpperCase();
  return `${hex.slice(0, 7)}${a}`;
}
