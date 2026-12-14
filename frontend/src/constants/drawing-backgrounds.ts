// 합동 그리기 칸의 기본 배경 6장. 칸 비율(9:4, 1080×480)로 잘라 둔 사진이다.
// 출처와 라이선스: docs/ops/image-credits.md. 사진을 바꾸면 그 문서도 같이 고친다.
// 서버가 받는 값 default-1~6의 순서는 바꾸지 않는다.

export type DrawingBackground = { id: string; label: string; image: number };

export const DRAWING_BACKGROUNDS: DrawingBackground[] = [
  { id: 'default-1', label: '트랙 라인', image: require('../../assets/drawing-backgrounds/1-track-line.jpg') },
  { id: 'default-2', label: '트랙 레인', image: require('../../assets/drawing-backgrounds/2-track-lanes.jpg') },
  { id: 'default-3', label: '스프린트', image: require('../../assets/drawing-backgrounds/3-sprint-lanes.jpg') },
  { id: 'default-4', label: '새벽 들길', image: require('../../assets/drawing-backgrounds/4-country-dawn.jpg') },
  { id: 'default-5', label: '호수 안개', image: require('../../assets/drawing-backgrounds/5-lake-mist.jpg') },
  { id: 'default-6', label: '해 질 녘 도로', image: require('../../assets/drawing-backgrounds/6-dusk-road.jpg') },
];
