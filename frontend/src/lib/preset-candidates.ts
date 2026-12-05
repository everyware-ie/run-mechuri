export const CANDIDATE_PRESETS = [
  { id: 'spark-particles', label: '불꽃 입자', shortLabel: '불꽃', symbol: 'flame' },
  { id: 'footprint-glow', label: '발자국 잔광', shortLabel: '발자국', symbol: 'shoeprints.fill' },
  { id: 'quail-runner', label: '메추리', shortLabel: '메추리', symbol: 'bird.fill' },
] as const;

export type CandidatePreset = (typeof CANDIDATE_PRESETS)[number]['id'];

export function isCandidatePreset(preset: string): preset is CandidatePreset {
  return CANDIDATE_PRESETS.some(candidate => candidate.id === preset);
}

/** 메추리 효과에 쓰는 기본 팔레트(따뜻한 흰색 제외). */
export const CANDIDATE_PASTELS = ['#FF985C', '#8EF0CE', '#8ECFFF', '#FFADD5', '#C5AEFF'] as const;

/** 영상 규격(RouteRendererModule.swift ClipSpec): 9초 그리기, 3초 머무름, 30fps. 썸네일은 영상의 마지막 프레임과 같은 시점을 그린다. */
export const CANDIDATE_DRAW_SECONDS = 9;
export const CANDIDATE_LAST_FRAME_HOLD_SECONDS = (3 * 30 - 1) / 30;
