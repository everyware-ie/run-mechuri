// 새 프리셋 후보(탐색용, 2026-12-02). 시안 docs/design/preset-references.html(phs00/docs/preset-references 브랜치)의 "더 해 본 시안" 모두:
// beaconB(불꽃 입자), beaconC(발자국 잔광), basicPace(속도 굵기), retroA(반짝이 커서), retroB(픽셀 선),
// 구간 점등 segmentsB(활주로 불빛), segmentsQ(메추리), segmentsC1(이음 마디), segmentsC2(번갈아 밝기).
// 팀이 넣기로 정하기 전이라 PRD, FRD에는 없다. 미리보기, 영상(CandidateDrawing.swift), 보관함 썸네일이 같은 그림을 그린다.
// 기록: docs/product/features/preset-candidates.md

export const CANDIDATE_PRESETS = [
  { id: 'spark-particles', label: '불꽃 입자', shortLabel: '불꽃', symbol: 'flame' },
  { id: 'footprint-glow', label: '발자국 잔광', shortLabel: '발자국', symbol: 'shoeprints.fill' },
  { id: 'pace-width', label: '속도 굵기', shortLabel: '속도', symbol: 'scribble.variable' },
  { id: 'sparkle-cursor', label: '반짝이 커서', shortLabel: '반짝이', symbol: 'cursorarrow.rays' },
  { id: 'pixel-line', label: '픽셀 선', shortLabel: '픽셀', symbol: 'square.grid.3x3.fill' },
  { id: 'runway-lights', label: '활주로 불빛', shortLabel: '활주로', symbol: 'lightbulb.led.fill' },
  { id: 'quail-runner', label: '메추리', shortLabel: '메추리', symbol: 'bird.fill' },
  { id: 'neon-joints', label: '이음 마디', shortLabel: '마디', symbol: 'circle.and.line.horizontal' },
  { id: 'neon-alternate', label: '번갈아 밝기', shortLabel: '번갈아', symbol: 'circle.lefthalf.filled' },
] as const;

export type CandidatePreset = (typeof CANDIDATE_PRESETS)[number]['id'];

export function isCandidatePreset(preset: string): preset is CandidatePreset {
  return CANDIDATE_PRESETS.some(candidate => candidate.id === preset);
}

/** 시안의 반짝이와 픽셀 표식에 쓰는 앱 기본 팔레트 다섯 색(따뜻한 흰색 제외). */
export const CANDIDATE_PASTELS = ['#FF985C', '#8EF0CE', '#8ECFFF', '#FFADD5', '#C5AEFF'] as const;

/** 속도 굵기 곡선의 칸 수. 경로 길이 비율 0~1을 이만큼 나눈 자리마다 0(빠름)~1(느림) 값을 둔다. */
export const PACE_CURVE_STEPS = 270;

/** 시안의 예시 속도(지어낸 값). 샘플 기록은 속도가 일정해서 굵기가 달라지지 않으므로 이것을 쓴다. */
export function examplePaceCurve(): number[] {
  const pace = (u: number) => 0.5 + 0.22 * Math.sin(u * 6.283 * 2.3 + 0.7) + 0.16 * Math.sin(u * 6.283 * 5.1 + 1.9) + 0.08 * Math.sin(u * 6.283 * 9.7 + 4.2);
  return Array.from({ length: PACE_CURVE_STEPS + 1 }, (_, i) => Math.min(1, Math.max(0, pace(i / PACE_CURVE_STEPS))));
}

/**
 * 구간 페이스(초/km, buildPaceTimeline)를 0(빠름)~1(느림)로 바꾼다. 아주 빠르거나 느린 몇 곳에 끌려가지 않게
 * 10%, 90% 자리 값을 양 끝으로 삼는다. 페이스가 없거나 거의 일정하면 가운데(0.5)로 둔다.
 */
export function paceCurveFromTimeline(timeline: number[]): number[] {
  const valid = timeline.filter(v => Number.isFinite(v) && v > 0);
  if (valid.length < 2) return [];
  const sorted = [...valid].sort((a, b) => a - b);
  const lo = sorted[Math.floor(sorted.length * 0.1)], hi = sorted[Math.floor(sorted.length * 0.9)];
  if (!(hi - lo > 1)) return timeline.map(() => 0.5);
  return timeline.map(v => Number.isFinite(v) && v > 0 ? Math.min(1, Math.max(0, (v - lo) / (hi - lo))) : 0.5);
}

/** 속도 굵기 곡선. 미리보기, 영상, 썸네일이 같은 값을 쓰도록 한 곳에서 만든다. 후보가 아니면 비어 있다. */
export function candidatePaceCurve(preset: string, sampleRun: boolean, paceTimeline: number[]): number[] {
  if (!isCandidatePreset(preset)) return [];
  return sampleRun ? examplePaceCurve() : paceCurveFromTimeline(paceTimeline);
}

/** 영상 규격(RouteRendererModule.swift ClipSpec): 9초 그리기, 3초 머무름, 30fps. 썸네일은 영상의 마지막 프레임과 같은 시점을 그린다. */
export const CANDIDATE_DRAW_SECONDS = 9;
export const CANDIDATE_LAST_FRAME_HOLD_SECONDS = (3 * 30 - 1) / 30;
