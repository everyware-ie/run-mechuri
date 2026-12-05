import { CANDIDATE_PRESETS, isCandidatePreset } from './preset-candidates';

it('시안에서 출시하기로 한 세 효과만 렌더러에 등록한다', () => {
  expect(CANDIDATE_PRESETS.map(p => p.id)).toEqual(['spark-particles', 'footprint-glow', 'quail-runner']);
  expect(isCandidatePreset('pixel-line')).toBe(false);
});
