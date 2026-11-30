// FRD: docs/specs/frd/group-drawing.md §5 칸 배경
// 합동 그리기 칸의 기본 이미지 6장. 앱 전체 기본 배경(default-backgrounds.ts)과 따로 둔다.
// 칸 모양이 배치마다 달라서 한 장을 잘라 쓰지 않고 배치별로 따로 자른 두 벌을 둔다.
//   portrait: 1080×1920(2×2 칸, 9:16)  wide: 1080×480(세로 4행 칸, 9:4)
// 출처와 라이선스: docs/ops/image-credits.md (전부 CC0). 사진을 바꾸면 그 문서도 같이 고친다.
// 파일명은 ASCII만 쓴다(Metro 에셋 서버가 한글 경로를 못 읽는다).

import type { Layout } from '@/lib/drawing';

export type DrawingBackground = {
  /** 서버에 저장되는 값. 순서를 바꾸거나 지우지 않는다 */
  id: string;
  label: string;
  portrait: number; // require() 결과
  wide: number;
};

export const DRAWING_BACKGROUNDS: DrawingBackground[] = [
  { id: 'default-1', label: '트랙 라인', portrait: require('../../assets/drawing-backgrounds/1-track-line-portrait.jpg'), wide: require('../../assets/drawing-backgrounds/1-track-line-wide.jpg') },
  { id: 'default-2', label: '트랙 레인', portrait: require('../../assets/drawing-backgrounds/2-track-lanes-portrait.jpg'), wide: require('../../assets/drawing-backgrounds/2-track-lanes-wide.jpg') },
  { id: 'default-3', label: '스프린트', portrait: require('../../assets/drawing-backgrounds/3-sprint-lanes-portrait.jpg'), wide: require('../../assets/drawing-backgrounds/3-sprint-lanes-wide.jpg') },
  { id: 'default-4', label: '새벽 들길', portrait: require('../../assets/drawing-backgrounds/4-country-dawn-portrait.jpg'), wide: require('../../assets/drawing-backgrounds/4-country-dawn-wide.jpg') },
  { id: 'default-5', label: '호수 안개', portrait: require('../../assets/drawing-backgrounds/5-lake-mist-portrait.jpg'), wide: require('../../assets/drawing-backgrounds/5-lake-mist-wide.jpg') },
  { id: 'default-6', label: '해 질 녘 도로', portrait: require('../../assets/drawing-backgrounds/6-dusk-road-portrait.jpg'), wide: require('../../assets/drawing-backgrounds/6-dusk-road-wide.jpg') },
];

/** 칸 배치에 맞는 이미지를 고른다. 세로 4행은 가로 띠, 2×2는 세로 컷이다. */
export function drawingBackgroundSource(bg: DrawingBackground, layout: Layout): number {
  return layout === 'ROWS_4' ? bg.wide : bg.portrait;
}
