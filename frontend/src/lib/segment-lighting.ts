import { stackedAlpha } from './light-runner';
import { cumulativeDistances, segmentUnitMeters, type Point } from './route-projection';

/** 구간은 실제 기록 거리로 나누고, 화면 선 위에서는 이 비율로 표시한다. */
export function lightingDistanceMeters(recordMeters: number | undefined, points: Point[]): number {
  if (recordMeters !== undefined && Number.isFinite(recordMeters) && recordMeters > 0) return recordMeters;
  const meters = cumulativeDistances(points).at(-1) ?? 0;
  return Number.isFinite(meters) && meters > 0 ? meters : 0;
}

export function lightingSegments(meters: number) {
  if (!Number.isFinite(meters) || meters <= 0) return [];
  const unit = segmentUnitMeters(meters);
  return Array.from({ length: Math.ceil(meters / unit) }, (_, index) => ({
    startFraction: index * unit / meters,
    endFraction: Math.min(meters, (index + 1) * unit) / meters,
    endMeters: Math.min(meters, (index + 1) * unit),
  }));
}

// 1080×1920 기준. 선이 굵어져도 표식은 완만하게 커져 그림보다 앞서 보이지 않는다.
// 경계 점은 밝은 점 하나와 은은한 빛이다(2026-11-30). 완주 끝점은 조금 더 크다.
export function segmentMarkerSize(widthScale: number) {
  const scale = Math.sqrt(widthScale);
  return { coreRadius: SEGMENT_LIGHT.markerCoreRadius * scale, finishCoreRadius: SEGMENT_LIGHT.finishCoreRadius * scale,
    glowRadius: SEGMENT_LIGHT.markerGlowRadius * scale, finishGlowRadius: SEGMENT_LIGHT.finishGlowRadius * scale };
}

// FRD route-rendering §6-3 구간 점등의 2026-11-30 개정. 미리보기(route-preview.tsx)·썸네일과
// Swift 렌더러(modules/route-renderer/ios/PresetSpecs.swift)가 같은 이름, 같은 값을 쓴다(preset-spec-parity.test.ts).
// 시간은 초, 길이는 1080×1920 캔버스 기준.
export const SEGMENT_LIGHT = {
  /** 구간이 켜질 때 흐린 선에서 밝은 선으로 바뀌는 시간. */
  onSeconds: 0.3,
  /** 켜지는 순간 빛이 더 번졌다가 가라앉는 시간과 세기. */
  flashSeconds: 0.7,
  flashBoost: 1.3,
  /** 마지막 구간이 켜지면 켜진 구간 전체가 한 번 더 밝아지는 시간과 세기. */
  pulseSeconds: 0.9,
  pulseBoost: 0.8,
  /** 경계 점이 켜질 때 잠깐 커졌다 돌아오는 시간과 크기. */
  popSeconds: 0.5,
  popBoost: 0.7,
  markerCoreRadius: 10,
  finishCoreRadius: 12,
  markerGlowRadius: 28,
  markerGlowOpacity: 0.55,
  /** 완주 끝점은 마지막 정지 장면에서 조금 더 크고 살짝 더 밝다(FRD §6-3 구간 점등). 시안은 점만 크다. */
  finishGlowRadius: 35,
  finishGlowOpacity: 0.75,
  /** km 글자: 켜진 뒤 이 시간 동안 크고 또렷하다가 작고 흐리게 남는다. */
  labelBigSeconds: 1.2,
  labelBigSize: 44,
  labelSmallSize: 38,
  labelSmallOpacity: 0.6,
  labelOffsetX: 36,
  labelOffsetY: -32,
  /** 그려지는 선 끝(머리). 끝으로 갈수록 밝아지는 길이와 둘레의 빛 번짐. */
  headTipPx: 100,
  headTipParts: 6,
  headGlowRadius: 36,
  headDotRadius: 6.8,
  /** 머리 쪽 선 굵기(뒤 끝 기준, 머리 쪽으로 35% 굵어짐). */
  headTipWidth: 6.8,
  /** 미리 깔린 흐린 전체 경로. */
  ghostWidth: 6.4,
  ghostOpacity: 0.16,
  /** 구간 선: 켜지기 전 흐린 선에서 켜지면 굵고 밝은 선으로(시안 2026-12-01). */
  lineWidth: 6.8,
  lineWidthOn: 8.8,
  lineOpacity: 0.5,
  lineOpacityOn: 0.96,
  /** 켜진 구간의 빛 세 겹(light-runner의 glowLayers). 세기 = glowStrength × 번쩍임·맥박(state.glow) × 켜짐(on). */
  glowWidth: 8,
  glowStrength: 0.9,
  /** 따뜻한 흰색 선의 주변 빛. 다른 색은 고른 파스텔 그대로 번진다(11/20 회의, 파스텔 톤 유지). */
  warmGlow: '#FFC4A3',
} as const;

const WARM = '#FFF3EC';

/** 주변 빛은 고른 색 그대로(따뜻한 흰색만 연한 살구색), 밝은 중심은 흰색 쪽으로 당긴 색. */
export function segmentLightColors(color: string) {
  const glow = color.toUpperCase() === WARM ? SEGMENT_LIGHT.warmGlow : color;
  if (color.toUpperCase() === WARM) return { glow, core: color };
  const channels = [1, 3, 5].map(offset => parseInt(color.slice(offset, offset + 2), 16));
  const core = '#' + channels.map(v => Math.round(v * 0.22 + 255 * 0.78).toString(16).padStart(2, '0')).join('').toUpperCase();
  return { glow, core };
}

/**
 * 그려지는 선 끝(머리)의 index번째 겹. 조각을 끝과 끝으로 잇지 않고 index번째 조각의 시작에서 머리까지 그려 겹쳐 쌓는다.
 * 조각을 이으면 굽은 길에서 이음매가 계단처럼 보였다(2026-12-02, 불빛 러너 꼬리와 같은 방식). 쌓인 결과가 조각마다
 * 시안의 밝기(0.5 → 0.95)가 된다. back은 머리에서 겹의 시작까지 거리(1080 기준, 경로 크기 1배)다.
 */
export function segmentHeadTipLayer(index: number) {
  'worklet';
  const n = SEGMENT_LIGHT.headTipParts, a = index / n, b = (index + 1) / n;
  const below = index > 0 ? 0.5 + 0.45 * (index / n) : 0;
  return {
    back: SEGMENT_LIGHT.headTipPx * (1 - a),
    width: SEGMENT_LIGHT.headTipWidth * (1 + 0.35 * b),
    opacity: stackedAlpha(below, 0.5 + 0.45 * b),
  };
}

/** 경계의 거리 글자. 0.5km 단위는 소수 한 자리, 나머지는 정수. */
export function segmentLabel(endMeters: number) {
  const km = Math.round(endMeters / 100) / 10;
  return `${Number.isInteger(km) ? km.toFixed(0) : km.toFixed(1)} km`;
}

function easeOutCubic(t: number) {
  'worklet';
  const x = Math.min(1, Math.max(0, t));
  return 1 - Math.pow(1 - x, 3);
}

/**
 * 구간이 켜진 뒤 경과 시간(age, 초)과 완주 뒤 경과 시간(hold, 초, 완주 전이면 음수)으로 연출 값을 계산한다.
 * on: 흐린 선(0)에서 밝은 선(1)으로. glow: 빛 번짐 배율. pop: 경계 점 크기 배율. big: km 글자가 큰 상태인지.
 */
export function segmentLightingState(age: number, hold: number) {
  'worklet';
  const lit = age >= 0;
  const flash = lit ? Math.max(0, 1 - age / SEGMENT_LIGHT.flashSeconds) : 0;
  const pulse = hold >= 0 ? 1 + SEGMENT_LIGHT.pulseBoost * Math.max(0, 1 - hold / SEGMENT_LIGHT.pulseSeconds) : 1;
  return {
    lit,
    on: lit ? easeOutCubic(age / SEGMENT_LIGHT.onSeconds) : 0,
    glow: (1 + SEGMENT_LIGHT.flashBoost * flash) * pulse,
    pop: lit && age < SEGMENT_LIGHT.popSeconds ? 1 + SEGMENT_LIGHT.popBoost * Math.sin(Math.PI * age / SEGMENT_LIGHT.popSeconds) : 1,
    big: lit && age < SEGMENT_LIGHT.labelBigSeconds,
  };
}
