import { TraceRouteLayer } from './trace-route-layer';
import { VOLT_METRICS, voltMetricValue } from '@/lib/volt-metrics';
import { HandDrawingLayer, type ActiveHandStroke, type HandStrokeEditing } from './hand-drawing-layer';
import { EMPTY_HAND_DRAWING, type HandStroke } from '@/lib/hand-drawing';
import { SegmentGlowMarker } from './segment-glow-marker';
import { CandidatePresetLayer } from './preset-candidates';
import { isCandidatePreset, type CandidatePreset } from '@/lib/preset-candidates';
import { lightingDistanceMeters, lightingSegments, SEGMENT_LIGHT, segmentHeadTipLayer, segmentLabel, segmentLightColors, segmentLightingState, segmentMarkerSize } from '@/lib/segment-lighting';
import { runnerLightColors, resolveRouteStyle, resolveStampFont, resolveStampColor, textContrastColor, type RouteStyle, type TextStyleChoice } from '@/lib/editor-style';
import { buildPaceTimeline, paceAtProgress } from '@/lib/pace-timeline';
import { cometLayer, cometLength, cometSegment, glowLayers, LIGHT_RUNNER, lightRunnerEnding, lightRunnerRing, withAlpha } from '@/lib/light-runner';
import { captionLines, captionMetrics, freeCaptionLines, freeCaptionMetrics, normalizeCaption } from '@/lib/caption-layout';
import { captionItems, isFreeCaption } from '@/lib/stamp-caption';
import { estimateOneLineTextWidth, estimateStampTextWidth, fitStampColumns } from '@/lib/stamp-columns';
import { useIsFocused } from 'expo-router';
import { Canvas, Circle, DashPathEffect, Group, Path, RadialGradient, RoundedRect, Shadow, Skia, Text as SkiaText, vec, type SkFont } from '@shopify/react-native-skia';
import { useSegmentLabelFont } from '@/hooks/use-segment-label-font';
import { memo, useEffect, useMemo, useState, type ComponentProps } from 'react';
import { AppState, View } from 'react-native';
import Reanimated, {
  useAnimatedStyle,
  useAnimatedReaction,
  useDerivedValue,
  useFrameCallback,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import {
  Circle as SvgCircle,
  G,
  Rect as SvgRect,
  Line,
  Svg,
  Text as SvgText,
  TSpan,
} from 'react-native-svg';

import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  cumulativeCanvasDistances,
  projectPoints,
  pointAtDistance,
  type CanvasPoint,
  type Point,
} from '@/lib/route-projection';
import { applySmoothing, type SmoothOptions } from '@/lib/route-smoothing';
import { formatDistanceKm, formatDuration, formatHeartRate, formatPace, formatStampDate } from '@/lib/stamp-format';

import type { RunRecord } from '../../modules/health-kit-bridge/src/HealthKitBridge.types';

export const IDENTITY_SMOOTH: SmoothOptions = { smooth: 0, corner: 0 };

// result-editing FRD §7 · route-rendering FRD §7. '날짜'·'장소'는 시안 S6(2026-09-01)에서
// 추가 — route-rendering §7은 원래 넷이었다(확인 노트 기록).
export type VoltExtra = 'calories' | 'cadence' | 'elevation';
export type StampItem = 'distance' | 'time' | 'pace' | 'heartRate' | 'date' | 'place';
export type StampMode = 'always' | 'after' | 'hidden';
/** 각인 배치 프리셋. row/hero는 자체 제작, 나머지 6개(stack~line)는 디자인
 * 프로젝트("런 기록 카드 프리셋" 2a~2f, 2026-09-02) 그대로 포팅했다. 각각
 * 어떻게 생겼는지는 stampLayoutDescriptors 함수 본문의 분기 주석 참고. */
export type StampLayout = 'volt' | 'row' | 'stack' | 'bar' | 'corner' | 'glass' | 'rail' | 'line';

export const STAMP_LAYOUTS: { id: StampLayout; label: string }[] = [
  { id: 'corner', label: '코너' }, // 2c 코너 분산
  { id: 'volt', label: '볼트' },
  { id: 'glass', label: '글래스' }, // 2d 글래스 플레이트
  { id: 'rail', label: '레일' }, // 2e 사이드 레일
  { id: 'stack', label: '스택' }, // 2a 좌하단 스택
  { id: 'bar', label: '스탯바' }, // 2b 하단 스탯 바
  { id: 'line', label: '원라인' }, // 2f 원 라인
  // 'row'(간결)는 2026-09-16 결정으로 선택 목록에서 뺐다 — 원라인과 비슷해 고를 때
  // 헷갈린다는 이유. 렌더링 분기 자체는 남겨 둔다 — layout 필드가 없는 옛 저장분의
  // fallback 대상이라서(아래 stampLayoutDescriptors 'row' 분기 참고).
];

/** 화면에 바로 쓰는 문구 하나. 자리는 화면 가운데로부터의 오프셋(캔버스 px), 크기는
 * FREE_CAPTION_SIZE(caption-layout.ts)에 곱하는 배율이다. */
export type CaptionItem = { id: string; text: string; offset: { x: number; y: number }; scale: number };

export type StampConfig = TextStyleChoice & {
  /** §7-3 표시 타이밍. 시안 S6엔 UI가 없어(2026-09-01) 항상 'always' — 확인 노트 참고. */
  mode: StampMode;
  /** 배치 프리셋. 기존 저장분엔 없어 렌더 시 'row'로 방어. */
  layout: StampLayout;
  enabled: Record<StampItem, boolean> & Partial<Record<VoltExtra, boolean>>;
  /** 시안 S6 "한 줄 문구" — 결과물에 얹는 자유 텍스트. 직접 개행만 저장하고 자동 개행은 렌더 시 계산한다. 빈 문자열이면 안 그린다. */
  caption: string;
  /** '장소' 각인 값 — 트랙 좌표를 역지오코딩해 채운다(edit.tsx). 비면 장소 항목은 안 나온다. */
  placeName: string;
  /** 각인 묶음(문구 + 항목)은 하나의 묶음 — 위치 하나만 갖는다. 기본 자리(§7-5) 오프셋(캔버스 px). */
  position: { x: number; y: number };
  /** 각인 묶음 크기 배율(2026-09-02 추가). 기본 자리(anchor)는 그대로 두고 글자 크기·
   * 내부 간격만 이 값을 곱해 키우거나 줄인다 — 기존 저장분엔 없는 필드라 읽을 때
   * `?? 1`로 방어. */
  scale?: number;
  /** 스토리형 편집(2026-10-04, result-editing §7): 인스타처럼 화면에 바로 쓰는 문구들. 러닝 데이터
   * 프리셋과 상관없고 여러 개다. 있으면 위의 caption은 쓰지 않는다. 없으면 옛 저장분이라 문구
   * 하나가 프리셋 안에 있다(lib/stamp-caption.ts). */
  captions?: CaptionItem[];
  /** 개발 중에만 쓰던 문구 하나짜리 형식(2026-10-04). 읽을 때 captions로 바꾼다. */
  captionOffset?: { x: number; y: number };
  captionScale?: number;
  /** 러닝 데이터를 숨겼는지(result-editing §7-2). 문구는 숨기지 않는다. */
  hidden?: boolean;
};

export const IDENTITY_STAMP: StampConfig = {
  mode: 'always',
  layout: 'row',
  enabled: { distance: true, time: true, pace: true, heartRate: true, date: true, place: true },
  caption: '',
  placeName: '',
  position: { x: 0, y: 0 },
  scale: 1,
  captions: [],
  hidden: false,
};

// route-rendering FRD §7-5: 인스타 스토리에서 안 가려지는 영역. 원래 상단 14%·하단 20%
// 제안값이었으나(비대칭), 실기기 피드백(2026-09)으로 세로 가운데에 두기로 함 — 안전 영역
// 높이(0.66)는 그대로, 상하 여백만 같게(0.17). "[확인 필요]" — 실기기 전까지 제안값.
const SAFE_AREA_TOP_RATIO = 0.17;
const SAFE_AREA_BOTTOM_RATIO = 0.17;
const STAMP_DEFAULT_Y = CANVAS_HEIGHT * (1 - SAFE_AREA_BOTTOM_RATIO) - 90;

// 캔버스(1080x1920) 좌표 → 뷰 픽셀 변환. RoutePreview 내부(Canvas Group·SVG
// 오버레이)와 edit.tsx(각인 탭 히트테스트)가 정확히 같은 좌표를 쓰려면 이 계산이
// 한 곳에만 있어야 한다(2026-09-02, 각인 탭-선택 기능 추가하며 분리) — 따로
// 베끼면 언젠가 둘이 조용히 어긋난다.
export function computeFitTransform(
  viewWidth: number,
  viewHeight: number,
  fit: 'contain' | 'cover' | 'cover-safe',
  bottomInset = 0
): { fitScale: number; offsetX: number; offsetY: number; usableHeight: number } {
  const safeTop = CANVAS_HEIGHT * SAFE_AREA_TOP_RATIO;
  const safeHeight = CANVAS_HEIGHT * (1 - SAFE_AREA_TOP_RATIO - SAFE_AREA_BOTTOM_RATIO);
  // 실기기 피드백(2026-09-02): "인스타 스토리 영역(가이드) 버튼을 누르면 경로·각인이
  // 아래로 훅 이동한다" — bottomInset(바텀시트가 가리는 높이)을 'cover-safe'만
  // 빼고 'cover'는 반영하지 않아서, 가이드를 켜서 fit이 cover-safe → cover로
  // 바뀌는 순간 "시트를 뺀 화면"에서 "시트까지 포함한 전체 화면"으로 기준 높이
  // 자체가 갑자기 커져 offsetY가 크게 튀었다(§ SAFE_AREA_TOP/BOTTOM_RATIO가
  // 같은 값이라 그 차이만 없으면 두 fit의 offsetY 공식이 사실상 같다). 'contain'
  // (다른 화면들, bottomInset 안 씀)은 그대로 두고 cover·cover-safe만 같은
  // usableHeight를 쓰도록 맞췄다.
  const usableHeight = fit === 'contain' ? viewHeight : Math.max(1, viewHeight - bottomInset);

  const fitScale =
    fit === 'cover'
      ? Math.max(viewWidth / CANVAS_WIDTH, usableHeight / CANVAS_HEIGHT)
      : fit === 'cover-safe'
        ? Math.max(viewWidth / CANVAS_WIDTH, usableHeight / safeHeight)
        : Math.min(viewWidth / CANVAS_WIDTH, viewHeight / CANVAS_HEIGHT);
  const offsetX = (viewWidth - CANVAS_WIDTH * fitScale) / 2;
  const offsetY =
    fit === 'cover-safe'
      ? (usableHeight - safeHeight * fitScale) / 2 - safeTop * fitScale
      : fit === 'cover'
        ? (usableHeight - CANVAS_HEIGHT * fitScale) / 2
        : (viewHeight - CANVAS_HEIGHT * fitScale) / 2;

  return { fitScale, offsetX, offsetY, usableHeight };
}

// FRD: docs/specs/frd/route-rendering.md §5·§6 · docs/specs/frd/result-editing.md §2-1
//
// 렌더링은 "3안" 시안의 canvas 로직(neon 테마: 어두운 캔버스에 #FFF3EC 선 + #FF5A2B 글로우,
// 지나온 길 · 최근 잔광 · 머리 점, 구간 점등의 반짝임)을 그대로 옮긴 것이다. 시안은
// <canvas> 2D를 쓰고, 여기서는 같은 엔진 계열인 react-native-skia로 그린다 —
// react-native-svg 필터로는 canvas shadowBlur 글로우를 못 맞췄고, 프레임마다 SVG를
// 다시 그리는 비용도 컸다. Swift 렌더러(modules/route-renderer)도 같은 값을 맞춰야 한다.
//
// 최종 mp4를 굽는 AVFoundation 렌더러와는 별개의, 편집 중 실시간 미리보기.
// §2-2 "모든 조작은 즉시 미리보기에 반영된다"를 매번 재인코딩 없이 만족하기 위한 경로.

// 새 프리셋 후보(CandidatePreset)는 탐색용이다(2026-12-02). 영상과 썸네일도 같은 그림을 그린다.
export type RoutePreset = 'trace' | 'default-drawing' | 'light-runner' | 'segment-lighting' | CandidatePreset;

const DRAW_SECONDS = 9;
const HOLD_SECONDS = 3;
// 재생 버튼(2026-09-02)이 "한 번 재생하고 자동으로 멈춘다"의 길이를 재려고 밖에서도 씀.
export const CYCLE_SECONDS = DRAW_SECONDS + HOLD_SECONDS;
// 최종 영상(30fps)과 같은 시간 간격으로 각인 숫자를 샘플링한다.
// 경로는 UI 스레드의 매 프레임 진행률을 그대로 사용한다.
const STAMP_SAMPLE_FPS = 30;
const STAMP_SYNC_STEPS = DRAW_SECONDS * STAMP_SAMPLE_FPS;

// 시안 neon 테마 팔레트.
const GLOW = '#FF5A2B';

export type RouteTransform = { x: number; y: number; scale: number; rotationDeg: number };
export const IDENTITY_TRANSFORM: RouteTransform = { x: 0, y: 0, scale: 1, rotationDeg: 0 };

/** RouteTransform의 각 값을 Reanimated SharedValue로 들고 있는 버전 — edit.tsx가
 * 드래그 중 이 값들에 직접 쓰면(React state를 안 거침) Skia Group transform이
 * 네이티브 쪽에서만 갱신된다. transformShared 참고. */
export type RouteTransformShared = {
  x: ReturnType<typeof useSharedValue<number>>;
  y: ReturnType<typeof useSharedValue<number>>;
  scale: ReturnType<typeof useSharedValue<number>>;
  rotationDeg: ReturnType<typeof useSharedValue<number>>;
};

type Props = {
  points: Point[];
  preset: RoutePreset;
  transform: RouteTransform;
  routeStyle?: RouteStyle;
  handDrawing?: HandStroke[];
  activeHandDrawing?: ActiveHandStroke;
  selectedHandStrokeId?: string | null;
  handStrokeEditing?: HandStrokeEditing;
  /** 실기기 피드백(2026-09-02): "경로 이동이 뚝뚝 끊긴다" — 끌기·핀치 중엔
   * transform(React state, 매 프레임 리렌더)을 직접 안 바꾸고, edit.tsx가 이
   * SharedValue들에 바로 쓴다(터치를 처리하는 JS 스레드에서 쓰긴 하지만, 그
   * 갱신 자체는 React 리렌더를 안 거쳐 네이티브 쪽으로 바로 전달된다 — light-
   * runner의 진행률과 같은 경로). 손을 떼면 그 값을 transform(state)에 한 번만
   * 커밋해 지속되게 한다. 안 넘기면(다른 화면들) transform prop을 그대로 쓴다. */
  transformShared?: RouteTransformShared;
  smoothOptions: SmoothOptions;
  run: RunRecord;
  stampConfig: StampConfig;
  /** §7-1: 편집 중에만 인스타 안전 영역 가이드. 결과물엔 안 나온다. */
  showSafeAreaGuide?: boolean;
  /** §2-1: 조작 중(제스처)이면 그 시점에서 멈춘다. */
  isInteracting: boolean;
  viewWidth: number;
  viewHeight: number;
  /**
   * 'contain'(기본) — 9:16 전체가 다 보이게 맞춘다. 화면 비율이 9:16과 다르면
   * 위아래(또는 좌우)에 여백이 남는다(배경 이미지로 채워짐).
   * 'cover' — 화면을 꽉 채우고 넘치는 만큼 잘라낸다. 9:16 캔버스 전체를 기준으로
   * 자르기 때문에, 편집 화면처럼 실제 뷰 비율이 9:16보다 납작하면 위아래가 꽤
   * 잘려 나가 보인다는 실기기 피드백(2026-09-02)이 있었다.
   * 'cover-safe' — 캔버스 전체가 아니라 인스타 스토리 안전 영역(SAFE_AREA_TOP/BOTTOM_RATIO,
   * 어차피 스토리에 올리면 UI에 가려지는 부분)만 기준으로 꽉 채운다. 잘려 나가는
   * 부분이 "어차피 안 보이는 영역"이라 체감상 원본 그대로에 가깝다.
   * 실제 내보내기는 이 화면 크롭과 무관하게 항상 정확한 9:16 전체를 그린다
   * (RouteRendererModule.swift가 화면 크기가 아니라 CANVAS_WIDTH/HEIGHT 기준으로
   * 따로 계산) — 편집 중 미리보기에서만 화면을 꽉 채워 보여주는 표시 방식 차이일 뿐이다.
   */
  fit?: 'contain' | 'cover' | 'cover-safe';
  /**
   * cover-safe 전용: 뷰 하단에서 다른 UI(바텀시트 등)가 덮어서 실제로는 안 보이는
   * 높이(뷰 픽셀 단위). previewArea가 flex:1이라 바텀시트가 덮는 만큼까지 포함해서
   * viewHeight가 잡히는 경우, 이 값만큼 빼고 "실제로 보이는 높이"만 기준으로
   * 안전 영역을 채운다 — 안 그러면 안전 영역 하단 가까이 있는 각인이 시트 뒤로
   * 밀려 들어가 안 보인다. 기본 0(전부 보인다고 가정).
   */
  bottomInset?: number;
  /** 실기기 피드백(2026-09-02): 각인을 화면에서 직접 탭해 고를 때, 지금 각인이
   * "선택된" 대상임을 점선 박스로 보여준다(edit.tsx가 탭 히트테스트 결과로 켬). */
  stampSelected?: boolean;
  /** 2026-09-16 결정 — 경로 그림에도 각인과 같은 방식으로 만질 수 있는 영역을
   * 점선으로 보여준다(edit.tsx가 지금 단계가 "경로"인지로 켠다). */
  drawingSelected?: boolean;
  /** 실기기 피드백(2026-09-02): "재생 중엔 편집(경로·각인 이동)이 계속 느리다" —
   * 재생과 조작이 동시에 일어나지 않게 edit.tsx는 기본 정지(완성된 모습)로 두고
   * 명시적으로 재생 버튼을 눌렀을 때만 이 값을 true로 준다. false면
   * progressFraction을 강제로 1(완성 상태)로 취급 — elapsed 타이머 자체가 안
   * 돈다. 기본값은 true라 안 넘기는 기존 화면(background-selection.tsx 등)은
   * 원래 동작(항상 재생) 그대로 유지된다. */
  playing?: boolean;
  /** 편집 중과 저장 후에 동일한 캔버스 절대 위치로 표시한다. */
  stampPositionShared?: { x: SharedValue<number>; y: SharedValue<number> };
  /** 스토리형 편집(2026-10-04): 끌고 있는 문구의 자리. stampPositionShared와 같이 준다. */
  captionPositionShared?: { x: SharedValue<number>; y: SharedValue<number> };
  /** 끌고 있는 문구. 자기 레이어에서 captionPositionShared로 옮기고 점선을 그린다. */
  activeCaptionId?: string | null;
  /** 고쳐 쓰고 있는 문구. 편집 화면이 따로 보여 주므로 여기서는 그리지 않는다. */
  hiddenCaptionId?: string | null;
};

// 애니메이션 중(최대 60fps)마다 불리므로 SVG 문자열을 만들었다가 다시 파싱하는
// MakeFromSVGString은 쓰지 않는다 — Skia Path API로 바로 그린다(2026-09-01, 실기기
// 끊김 원인 중 하나였음). toSvgPath는 route-thumbnail.tsx 등 애니메이션이 없는
// 곳에서만 쓴다.
export function skPath(points: CanvasPoint[]) {
  const path = Skia.Path.Make();
  if (points.length === 0) return path;
  path.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) {
    if ((points[i].segment ?? 0) !== (points[i - 1].segment ?? 0)) path.moveTo(points[i].x, points[i].y);
    else path.lineTo(points[i].x, points[i].y);
  }
  return path;
}

export function RoutePreview({
  points,
  preset,
  transform,
  transformShared,
  routeStyle,
  handDrawing = EMPTY_HAND_DRAWING,
  activeHandDrawing,
  selectedHandStrokeId,
  handStrokeEditing,
  smoothOptions,
  run,
  stampConfig,
  showSafeAreaGuide = false,
  isInteracting,
  viewWidth,
  viewHeight,
  fit = 'contain',
  bottomInset = 0,
  stampSelected = false,
  drawingSelected = false,
  playing = true,
  stampPositionShared,
  captionPositionShared,
  activeCaptionId = null,
  hiddenCaptionId = null,
}: Props) {
  const lineStyle = useMemo(() => resolveRouteStyle(routeStyle), [routeStyle]);
  const isFocused = useIsFocused();
  const [appState, setAppState] = useState(AppState.currentState);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', setAppState);
    return () => subscription.remove();
  }, []);
  // 스택에 남은 이전 화면과 비활성 앱은 재생 설정을 바꾸지 않고 작업만 멈춘다.
  const pauseAnimation = isInteracting || !isFocused || appState !== 'active';

  // §5: 다듬기는 그룹 변형(scale/rotate) 이전, 캔버스 좌표계에서 적용한다.
  const rawProjected = useMemo(() => projectPoints(points), [points]);
  const projected = useMemo(
    () => applySmoothing(rawProjected, smoothOptions),
    [rawProjected, smoothOptions]
  );
  const cumulative = useMemo(() => cumulativeCanvasDistances(projected), [projected]);
  const totalDistance = cumulative[cumulative.length - 1] ?? 0;
  const recordDistanceMeters = useMemo(() => lightingDistanceMeters(run.distanceMeters, points), [run.distanceMeters, points]);
  const paceTimeline = useMemo(() => buildPaceTimeline(points, run.averagePaceSecPerKm),
    [points, run.averagePaceSecPerKm]);

  const fullPath = useMemo(() => skPath(projected), [projected]);

  // 실기기 피드백(2026-09-02): 세 프리셋 다 이제 진행률을 Reanimated
  // SharedValue(UI 스레드)로 들고 있어서(아래 useUIThreadProgress), 여기 JS 쪽엔 "그리기 자체"를 위한 진행률 state가 더 이상
  // 없다 — 각인(거리·시간·페이스) 카운트업 숫자를 SVG로 그리는 데만 이 값이
  // 필요해서, 어느 프리셋이 켜져 있든 그 프리셋 레이어가 onProgressSample로
  // 영상과 같은 30fps 샘플을 올린다. 고정 각인은 별도 memo 경계로 갱신을 건너뛴다.
  const [uiStampProgress, setUiStampProgress] = useState(0);

  // §3: 프리셋을 바꾸면 처음부터 재생 — prop이 바뀐 렌더에서 상태만 리셋(React 권장 패턴,
  // ref는 안 건드린다).
  const [seenPreset, setSeenPreset] = useState(preset);
  if (seenPreset !== preset) {
    setSeenPreset(preset);
    setUiStampProgress(0);
  }

  // 재생을 다시 시작하면 각인 숫자와 불빛 러너의 파생값도 처음 상태로 맞춘다.
  // 세 프리셋의 시간 초기화는 공통 useUIThreadProgress가 처리한다.
  const [playToken, setPlayToken] = useState(0);
  const [seenPlaying, setSeenPlaying] = useState(playing);
  if (seenPlaying !== playing) {
    setSeenPlaying(playing);
    if (playing) {
      setUiStampProgress(0);
      setPlayToken((t) => t + 1);
    }
  }

  // 실기기 피드백(2026-09-02): "경로 이동이 뚝뚝 끊긴다" — transformShared를 안
  // 넘기는 화면(background-selection.tsx 등, 드래그 없음)을 위해 내부에도
  // SharedValue를 만들어 두고 transform prop이 바뀔 때 거기로 동기화한다.
  // transformShared가 있으면(edit.tsx) 그쪽을 대신 쓴다 — 둘 중 뭘 쓰든 아래
  // 파생값들은 항상 SharedValue만 읽으므로(참조는 매 렌더 ??로 고르지만 그
  // 안쪽 값 자체는 바뀌지 않음) 갈라치기 없이 하나의 코드 경로로 그린다.
  const internalX = useSharedValue(transform.x);
  const internalY = useSharedValue(transform.y);
  const internalScale = useSharedValue(transform.scale);
  const internalRotation = useSharedValue(transform.rotationDeg);
  useEffect(() => {
    if (!transformShared) {
      internalX.value = transform.x;
      internalY.value = transform.y;
      internalScale.value = transform.scale;
      internalRotation.value = transform.rotationDeg;
    }
  }, [transform, transformShared, internalX, internalY, internalScale, internalRotation]);
  const tx = transformShared?.x ?? internalX;
  const ty = transformShared?.y ?? internalY;
  const tScale = transformShared?.scale ?? internalScale;
  const tRotation = transformShared?.rotationDeg ?? internalRotation;

  // 캔버스 → 뷰 스케일. Skia Group은 캔버스 좌표(1080x1920)로 그리고 하나의 스케일로 축소.
  // contain=min(다 보이게, 여백 남음) / cover=max(캔버스 전체 기준 꽉 채움) /
  // cover-safe=max(안전 영역 기준, 시트에 안 가려진 높이만 채움). edit.tsx의 각인
  // 탭 히트테스트도 같은 computeFitTransform을 쓴다 — 계산이 어긋나면 안 된다.
  // early return(아래) 전에 계산해 두는 이유는 이 값들을 쓰는 groupTransform이
  // 훅(useDerivedValue)이라 early return 앞에 있어야 해서다.
  const { fitScale, offsetX, offsetY } = computeFitTransform(viewWidth, viewHeight, fit, bottomInset);

  // 안전 영역 가이드(아바타·닫기·답장창)는 실제로 스토리에 올라갔을 때 화면
  // 전체를 기준으로 인스타 자체 UI가 어디 놓이는지 보여주는 것이라, 미리보기
  // 크롭(fit·bottomInset — 바텀시트를 피하려고 우리 편집 화면에서만 쓰는 값)과는
  // 완전히 무관하게 항상 같은 자리(화면 전체에 꽉 채운 캔버스 기준)에 고정
  // 되어야 한다. 실기기 피드백(2026-09-02): 가이드를 예전처럼 content의 fit에
  // 얹어 'cover'로 같이 바꿨더니 이번엔 가이드 쪽이 위로 밀려 보였다(bottomInset
  // 만큼 화면이 좁아진 걸로 계산해서) — content의 fit·bottomInset과 완전히
  // 분리한 별도 계산(computeFitTransform은 훅이 아닌 순수 함수라 아무 데서나
  // 불러도 된다)으로 고쳤다.
  const guideFit = computeFitTransform(viewWidth, viewHeight, 'cover', 0);

  // 시안과 동일: translate(cx+tx, cy+ty) rotate scale translate(-cx,-cy). tx/ty/
  // tScale/tRotation(SharedValue)의 .value만 갱신되면 이 배열 전체가 네이티브
  // 쪽에서 다시 계산된다 — edit.tsx가 드래그 중 React state를 안 거치고 이
  // 값들에 바로 쓰면(transformShared), Group 변형이 리렌더 없이 프레임마다
  // 갱신된다(진행률 애니메이션과 같은 경로). offsetX/offsetY/fitScale처럼
  // 참조하는 일반 값이 바뀌면(예: 화면 회전) Reanimated가 자동으로 감지해
  // 다시 계산한다(위 hotStartFraction 등과 같은 패턴, 별도 deps 배열 불필요).
  const groupTransform = useDerivedValue(() => [
    { translateX: offsetX },
    { translateY: offsetY },
    { scale: fitScale },
    { translateX: CANVAS_WIDTH / 2 + tx.value },
    { translateY: CANVAS_HEIGHT / 2 + ty.value },
    { rotate: (tRotation.value * Math.PI) / 180 },
    { scale: tScale.value },
    { translateX: -CANVAS_WIDTH / 2 },
    { translateY: -CANVAS_HEIGHT / 2 },
  ]);

  // 선택 박스도 경로와 같은 Skia Group의 변형을 상속한다.
  // 숫자 카운트업 리렌더가 memo 경계를 깨지 않도록 원래 영역은 메모한다.
  const routeLocalBounds = useMemo(
    () => drawingSelected ? computeRouteLocalBounds(points) : null,
    [drawingSelected, points]
  );

  const stampPositionX = stampPositionShared?.x;
  const stampPositionY = stampPositionShared?.y;
  const stampPositionStyle = useAnimatedStyle(() => ({ transform: [
    { translateX: (stampPositionX?.value ?? 0) * fitScale },
    { translateY: (stampPositionY?.value ?? 0) * fitScale },
  ] }));
  const captionPositionX = captionPositionShared?.x;
  const captionPositionY = captionPositionShared?.y;
  const captionPositionStyle = useAnimatedStyle(() => ({ transform: [
    { translateX: (captionPositionX?.value ?? 0) * fitScale },
    { translateY: (captionPositionY?.value ?? 0) * fitScale },
  ] }));
  // 편집 화면은 러닝 데이터와 문구 레이어를 각자의 SharedValue로 옮긴다. 그때는 자리를
  // 0으로 계산하고 레이어 변형이 절대 위치를 맡는다. 다른 화면은 저장된 자리로 한 번에 그린다.
  const splitLayers = !!stampPositionShared && !!captionPositionShared;

  if (projected.length < 2 || fitScale <= 0) return <View style={{ width: viewWidth, height: viewHeight }} />;

  // 정지 상태(재생 버튼 안 누름)면 완성된 모습(진행률 1)을 보여준다 — 보관함
  // 썸네일이 "완성된 순간"만 보여주는 것과 같은 원칙.
  const stampProgressFraction = !playing ? 1 : uiStampProgress;
  // 실기기 피드백(2026-09): 드래그(이동·확대·회전) 중엔 Group 변형이 프레임마다
  // 바뀌어서 블러(Shadow)가 매 프레임 다시 계산된다 — 반경이 클수록(30~80px) 그
  // 비용이 커서 조작 중 끊김의 큰 원인이었다. 조작 중엔 블러 반경을 줄여 GPU 비용을
  // 낮추고, 손을 떼면(정지 상태) 원래 반경으로 돌아온다.
  //
  // 실기기 피드백(2026-09-02): 재생 "중"에도 — 조작 없이 가만히 보고만 있어도 —
  // 프레임이 뚝뚝 끊기고 그동안 프리셋 탭·터치까지 같이 느려졌다. 재생이 멈추면(그릴
  // 게 없으면) 전부 다시 빨라지는 것으로 봐서, 매 프레임 블러를 다시 계산하는 비용이
  // 터치를 처리하는 스레드까지 잡아먹고 있었다는 뜻 — 조작 중이 아니어도 블러를
  // 100%로 두지 않고 약 70%로 낮춘다("정지 상태"는 여기서 "재생도 안 하는 상태"를
  // 말한 게 아니라 "손을 뗐다"는 뜻이었을 뿐, 재생 자체의 비용은 그대로였다).
  // 2026-12-01: 불빛 러너와 구간 점등이 블러 그림자 대신 빛 세 겹을 쓰게 되어 이 배율을 쓰는 곳이 없어 지웠다.

  // 2026-09-16 결정 — 하나의 큰 envelope 대신, 서로 떨어진 항목 덩어리마다 각자의
  // 점선 박스를 그린다(computeStampHitRects, 코너·레일 등에서 특히 차이가 크다).
  const stampHitRects = stampSelected ? computeStampHitRects(run, stampConfig, splitLayers) : [];
  const activeCaption = splitLayers && activeCaptionId ? activeCaptionId : undefined;
  const excludeCaptionIds = [activeCaption, hiddenCaptionId ?? undefined].filter((id): id is string => !!id);
  const activeCaptionRects = activeCaption
    ? computeCaptionHitRects(run, stampConfig, { captionId: activeCaption, zeroOffsets: true }).map(hit => hit.rect) : [];
  const dashedBoxes = (boxes: CanvasRect[]) => boxes.length > 0 && <Svg width={viewWidth} height={viewHeight} style={{ position: 'absolute' }}>
    <G transform={`translate(${offsetX} ${offsetY}) scale(${fitScale})`}>
      {boxes.map((box, i) => (
        <SvgRect key={i} x={box.x} y={box.y} width={box.width} height={box.height}
          rx={16} stroke={GLOW} strokeWidth={3} strokeDasharray="10,8" fill="none" />
      ))}
    </G>
  </Svg>;
  const layerStyle = { position: 'absolute', top: 0, left: 0, width: viewWidth, height: viewHeight } as const;
  const fitProps = { fitScale, offsetX, offsetY, viewWidth, viewHeight };

  return (
    <View style={{ width: viewWidth, height: viewHeight }}>
      <RouteDrawingCanvas
        lineStyle={lineStyle} preset={preset} projected={projected} cumulative={cumulative} totalDistance={totalDistance} recordDistanceMeters={recordDistanceMeters}
        fullPath={fullPath} groupTransform={groupTransform}
        pauseAnimation={pauseAnimation} playing={playing}
        playToken={playToken} onProgressSample={setUiStampProgress} selectionBounds={routeLocalBounds}
        routeScale={tScale} routeRotationDeg={tRotation}
      />

      <HandDrawingLayer strokes={handDrawing} active={activeHandDrawing} selectedId={selectedHandStrokeId} editing={handStrokeEditing} width={viewWidth} height={viewHeight}
        offsetX={offsetX} offsetY={offsetY} scale={fitScale} />

      {/* 안전 영역 가이드는 이 Svg에만 — 각인과 분리해 뒀다(바로 아래 각인 Svg
          설명 참고). Svg 자체는 항상 뷰 전체 크기로 두고(잘림 없음), content와는
          별개인 guideFit(위 설명 — 화면 전체 기준 고정)을 <G transform>으로
          적용한다 — content의 offsetX/offsetY/fitScale(fit·bottomInset에 따라
          바뀔 수 있음)과는 항상 다를 수 있다(뷰 밖으로 나가는 것 자체는
          previewArea의 overflow:hidden이 처리, 이건 의도된 동작). */}
      {showSafeAreaGuide && (
        <Svg style={{ position: 'absolute', top: 0, left: 0 }} width={viewWidth} height={viewHeight}>
          <G transform={`translate(${guideFit.offsetX} ${guideFit.offsetY}) scale(${guideFit.fitScale})`}>
            <SafeAreaGuide />
          </G>
        </Svg>
      )}

      {/* 러닝 데이터와 선택 박스가 같은 절대 위치 변형을 공유한다. 문구도 자기 레이어에서 같은 방식이다. */}
      {splitLayers ? <>
        <Reanimated.View pointerEvents="none" style={[layerStyle, stampPositionStyle]}>
          <StampPreviewLayer run={run} config={stampConfig} progressFraction={stampProgressFraction} paceTimeline={paceTimeline}
            options={{ part: 'items', zeroOffsets: true }} {...fitProps} />
          {dashedBoxes(stampHitRects)}
        </Reanimated.View>
        {/* 가만히 있는 문구들은 저장된 자리에 그대로 그린다. 끌고 있는 문구만 자기 레이어로 옮긴다. */}
        <View pointerEvents="none" style={layerStyle}>
          <StampPreviewLayer run={run} config={stampConfig} progressFraction={stampProgressFraction} paceTimeline={paceTimeline}
            options={{ part: 'caption', excludeCaptionIds }} {...fitProps} />
        </View>
        {activeCaption && <Reanimated.View pointerEvents="none" style={[layerStyle, captionPositionStyle]}>
          <StampPreviewLayer run={run} config={stampConfig} progressFraction={stampProgressFraction} paceTimeline={paceTimeline}
            options={{ part: 'caption', captionId: activeCaption, zeroOffsets: true }} {...fitProps} />
          {dashedBoxes(activeCaptionRects)}
        </Reanimated.View>}
      </> : <View pointerEvents="none" style={layerStyle}>
        <StampPreviewLayer run={run} config={stampConfig} progressFraction={stampProgressFraction} paceTimeline={paceTimeline}
          options={{ excludeCaptionIds: hiddenCaptionId ? [hiddenCaptionId] : undefined }} {...fitProps} />
      </View>}
    </View>
  );
}

// 각인 숫자만 바뀔 때 Canvas children이 새로 생기면 Skia root.render가 다시 실행된다.
// 프리셋 내부 memo 외에 Canvas 자체도 경계 안에 둬 경로 트리 갱신을 건너뛴다.
export const RouteDrawingCanvas = memo(function RouteDrawingCanvas({
  preset, projected, cumulative, totalDistance, recordDistanceMeters, fullPath, groupTransform,
  pauseAnimation, playing, playToken, onProgressSample, selectionBounds, lineStyle, routeScale, routeRotationDeg, kmLabels = true, videoRate = false,
}: {
  preset: RoutePreset;

  routeScale: SharedValue<number>;
  routeRotationDeg: SharedValue<number>;
  lineStyle: ReturnType<typeof resolveRouteStyle>;
  projected: CanvasPoint[];
  cumulative: number[];
  totalDistance: number;
  recordDistanceMeters: number;
  fullPath: ReturnType<typeof skPath>;
  groupTransform: ComponentProps<typeof Group>['transform'];
  selectionBounds: CanvasCenterRect | null;
  pauseAnimation: boolean;
  playing: boolean;
  playToken: number;
  onProgressSample: (progress: number) => void;
  /** 구간 점등의 km 글자. 합동 그리기의 칸은 작아서 뺀다(group-drawing §5 경로 프리셋). */
  kmLabels?: boolean;
  /** 저장하는 영상과 같은 초당 30장으로 그린다. 여러 칸을 한 화면에서 되풀이할 때 쓴다 */
  videoRate?: boolean;
}) {
  return (
    <Canvas style={{ flex: 1 }}>
      <Group transform={groupTransform}>
        {preset === 'segment-lighting' && (
          <SegmentLayer
            projected={projected}
            cumulative={cumulative}
            totalDistance={totalDistance}
            recordDistanceMeters={recordDistanceMeters}
            fullPath={fullPath}
            isInteracting={pauseAnimation}
            videoRate={videoRate}
            playing={playing}
            onProgressSample={onProgressSample}
            lineStyle={lineStyle}
            routeScale={routeScale}
            routeRotationDeg={routeRotationDeg}
            kmLabels={kmLabels}
          />
        )}
        {isCandidatePreset(preset) && (
          <CandidateRunner
            key={`${preset}-${playToken}`}
            preset={preset}
            projected={projected}
            cumulative={cumulative}
            totalDistance={totalDistance}
            recordDistanceMeters={recordDistanceMeters}
            isInteracting={pauseAnimation}
            videoRate={videoRate}
            playing={playing}
            onProgressSample={onProgressSample}
            lineStyle={lineStyle}
          />
        )}
        {preset === 'light-runner' && (
          <LightRunnerLayer
            // 재생 버튼을 다시 누를 때마다(playToken 증가) 새로 마운트돼
            // 내부 Reanimated SharedValue(elapsed)가 0부터 다시 시작한다.
            key={playToken}
            projected={projected}
            cumulative={cumulative}
            totalDistance={totalDistance}
            fullPath={fullPath}
            isInteracting={pauseAnimation}
            videoRate={videoRate}
            playing={playing}
            onProgressSample={onProgressSample}
            lineStyle={lineStyle}
          />
        )}
        {(preset === 'default-drawing' || preset === 'trace') && (
          <DefaultDrawingLayer
            startPoint={preset === 'trace' ? projected[0] : undefined}
            fullPath={fullPath}
            isInteracting={pauseAnimation}
            videoRate={videoRate}
            playing={playing}
            onProgressSample={onProgressSample}
            lineStyle={lineStyle}
          />
        )}
        {selectionBounds && (
          <RoundedRect
            x={selectionBounds.cx - selectionBounds.width / 2}
            y={selectionBounds.cy - selectionBounds.height / 2}
            width={selectionBounds.width} height={selectionBounds.height}
            r={16} color={GLOW} style="stroke" strokeWidth={3}>
            <DashPathEffect intervals={[10, 8]} />
          </RoundedRect>
        )}
      </Group>
    </Canvas>
  );
});

// default-drawing — 시안 "plain" 그대로: 따뜻한 흰색 선, 글로우 없음(paint()의
// mode==='plain' 분기는 shadowBlur를 걸지 않는다). 다만 시안의 plain은 정지 화면이고
// FRD §6-1(경로 렌더링) "처음부터 선으로 그려져 나간다"는 애니메이션을 요구하므로
// 그리는 부분만 보여주되, 매 프레임 점을 다시 훑지 않도록 fullPath를 네이티브
// trim(start/end)으로 잘라 그린다(2026-09-01).
// 실기기 피드백(2026-09-03): "경로가 특정 지점에서 매번 멈칫한다" — 원인은 진짜
// 경로 렌더링(SharedValue 기반, 이 컴포넌트 안)이 아니라, 각인 숫자 동기화
// (onProgressSample→RoutePreview의 setUiStampProgress)가 부모를 리렌더시킬 때마다
// 이 컴포넌트도 같이 리렌더되면서(React가 자식 함수를 다시 호출) 매번 JSX를 새로
// 만들고 조정(reconcile)하는 비용이 들었던 것 — 그 비용이 재생과 같은 프레임에
// 몰리면 살짝씩 멎어 보인다. props(fullPath 등)가 실제로 안 바뀌었을 땐 이 비용
// 자체가 불필요하므로 memo로 건너뛰게 한다.
const DefaultDrawingLayer = memo(function DefaultDrawingLayer({
  startPoint,
  fullPath,
  videoRate,
  isInteracting,
  playing,
  onProgressSample,
  lineStyle,
}: {
  startPoint?: CanvasPoint;
  fullPath: ReturnType<typeof skPath>;
  videoRate?: boolean;
  isInteracting: boolean;
  playing: boolean;
  onProgressSample: (progress: number) => void;
  lineStyle: ReturnType<typeof resolveRouteStyle>;
}) {
  const progress = useUIThreadProgress(isInteracting, playing, onProgressSample, videoRate);
  if (startPoint) return <TraceRouteLayer path={fullPath} startPoint={startPoint} color={lineStyle.color}
    widthScale={lineStyle.widthScale} end={progress} />;
  return (
    <Group>
      <Path
        path={fullPath}
        start={0}
        end={progress}
        style="stroke"
        strokeWidth={9 * lineStyle.widthScale}
        strokeCap="round"
        strokeJoin="round"
        color={lineStyle.color}
      />
    </Group>
  );
});

// 불빛 러너 — 시안 "glow" 알고리즘 이식(paint() mode!=='plain'/'seg' 분기). 시안은 캔버스
// 폭 ~345px 기준으로 T.w=3(선 두께)·shadowBlur 10/20/26을 쓴다 — 우리 Skia 캔버스는 최종
// 출력과 같은 1080px 폭이라 그 비율(~3.13배)로 스케일한 값을 쓴다. 옅은 원본 + 지나온
// 길(+글로우) + 최근 잔광(강한 글로우) + 머리 점, 순서로 쌓는다.
//
// 세 프리셋은 같은 UI 스레드 시계를 사용하고, 각자의 경로/잔광 파생값만 다르다.
// 개발 중 성능 측정: 경로 좌표나 건강 값은 출력하지 않는다.
function reportPreviewFrames(stats: { frames: number; totalMs: number; maxMs: number; over34: number; over100: number; worstProgress: number }) {
  if (__DEV__) console.info('[preview-performance]', JSON.stringify({
    stampRenderer: 'native-shadow-pace', stampFps: STAMP_SAMPLE_FPS, frames: stats.frames, meanMs: Number((stats.totalMs / Math.max(1, stats.frames)).toFixed(2)),
    maxMs: Number(stats.maxMs.toFixed(2)), over34: stats.over34, over100: stats.over100,
    worstProgress: Number(stats.worstProgress.toFixed(3)),
  }));
}

function useUIThreadProgress(
  isInteracting: boolean,
  playing: boolean,
  onProgressSample: (progress: number) => void,
  videoRate = false,
) {
  return useUIThreadClock(isInteracting, playing, onProgressSample, videoRate).progress;
}

// 진행률과 함께 경과 시간(초)도 낸다. 불빛 러너의 마무리(§6-2)는 완주 뒤 시간을 쓴다.
function useUIThreadClock(
  isInteracting: boolean,
  playing: boolean,
  onProgressSample: (progress: number) => void,
  videoRate = false,
) {
  const held = useSharedValue(0);
  const elapsed = useSharedValue(0);
  const progress = useDerivedValue(() => Math.min(elapsed.value / DRAW_SECONDS, 1));

  const frameStats = useSharedValue({ frames: 0, totalMs: 0, maxMs: 0, over34: 0, over100: 0, worstProgress: 0 });
  const frameCallback = useFrameCallback((frameInfo) => {
    if (frameInfo.timeSincePreviousFrame === null) return;
    const ms = frameInfo.timeSincePreviousFrame;
    const before = elapsed.value;
    const delta = Math.min(0.1, ms / 1000) + held.value;
    // 화면은 초당 60장이나 120장이다. 30분의 1초가 찰 때까지 모았다가 한 번에 옮긴다
    if (videoRate && delta < 0.031) { held.value = delta; return; }
    held.value = 0;
    elapsed.value = (before + delta) % CYCLE_SECONDS;
    if (__DEV__) {
      if (before < DRAW_SECONDS) {
        frameStats.modify((stats) => {
          stats.frames++; stats.totalMs += ms;
          if (ms > stats.maxMs) { stats.maxMs = ms; stats.worstProgress = before / DRAW_SECONDS; }
          if (ms > 34) stats.over34++;
          if (ms > 100) stats.over100++;
          return stats;
        });
      }
      if (before < DRAW_SECONDS && elapsed.value >= DRAW_SECONDS) scheduleOnRN(reportPreviewFrames, { ...frameStats.value });
      if (elapsed.value < before) frameStats.value = { frames: 0, totalMs: 0, maxMs: 0, over34: 0, over100: 0, worstProgress: 0 };
    }
  }, false);

  useEffect(() => {
    frameCallback.setActive(!isInteracting && playing);
    return () => frameCallback.setActive(false);
  }, [isInteracting, playing, frameCallback]);

  // 재생 버튼(2026-09-02): 정지 상태(playing=false)에선 완성된 모습을 보여주고
  // (light-runner와 같은 원칙), 재생을 누를 때마다(playing이 true로 바뀔 때)
  // 처음부터 다시 그린다 — light-runner처럼 key={playToken}으로 컴포넌트를
  // 통째로 다시 마운트시키지 않고, 이 훅 안에서 직접 elapsed를 리셋한다.
  useEffect(() => {
    elapsed.set(playing ? 0 : DRAW_SECONDS);
    if (__DEV__) frameStats.set({ frames: 0, totalMs: 0, maxMs: 0, over34: 0, over100: 0, worstProgress: 0 });
  }, [playing, elapsed, frameStats]);

  // 30fps 영상의 프레임 진행률과 맞춘다. 끝 값 1과 반복 시작 0도 전달한다.
  useAnimatedReaction(
    () => Math.floor(progress.value * STAMP_SYNC_STEPS),
    (bucket, prevBucket) => {
      if (bucket !== prevBucket) {
        scheduleOnRN(onProgressSample, bucket / STAMP_SYNC_STEPS);
      }
    }
  );

  return { progress, elapsed };
}

// 실기기 피드백(2026-09-01) "html처럼 부드럽지 않다, 앱의 한계냐" — 한계가 아니라
// 구조 문제였다. 이전까지는 진행률(elapsed)을 React state로 두고 매 프레임 setState →
// 리렌더 → Skia가 새 트리를 받는 왕복을 거쳤다. 여기서는 진행률을 Reanimated
// SharedValue로 두고 useFrameCallback으로 UI 스레드에서 직접 갱신한다. Path의
// start/end, Circle의 cx/cy에 SharedValue를 그대로 넘기면(react-native-skia의
// Reanimated 연동) React 리렌더 없이 네이티브 쪽에서만 값이 갱신된다 — html의 raw
// canvas 루프에 가장 가까운 구조. 프리셋이 'light-runner'로 바뀔 때마다 이 컴포넌트가
// 새로 마운트되므로(부모의 preset 분기 렌더링), elapsed는 항상 0부터 새로 시작한다 —
// §3 "프리셋을 바꾸면 처음부터 재생" 규칙이 저절로 지켜진다.
//
// memo(2026-09-03): DefaultDrawingLayer와 같은 이유 — onProgressSample이
// 부모(RoutePreview)를 리렌더시킬 때마다 이 컴포넌트도 매번 다시 불려 도형
// 트리를 새로 만들고 조정하는 비용이 들었다. props가 실제로 안 바뀌었으면
// 그 비용을 건너뛴다.
const LightRunnerLayer = memo(function LightRunnerLayer({
  projected,
  cumulative,
  totalDistance,
  fullPath,
  videoRate,
  isInteracting,
  playing,
  onProgressSample,
  lineStyle,
}: {
  projected: CanvasPoint[];
  cumulative: number[];
  totalDistance: number;
  fullPath: ReturnType<typeof skPath>;
  videoRate?: boolean;
  isInteracting: boolean;
  playing: boolean;
  onProgressSample: (progress: number) => void;
  lineStyle: ReturnType<typeof resolveRouteStyle>;
}) {
  const light = runnerLightColors(lineStyle.color);
  const { progress, elapsed } = useUIThreadClock(isInteracting, playing, onProgressSample, videoRate);
  const targetDistance = useDerivedValue(() => totalDistance * progress.value);
  const widthScale = lineStyle.widthScale;
  const coreColor = light.colored ? light.core : lineStyle.color;

  // 잔광(혜성 꼬리) 길이는 시안처럼 경로 길이의 16%이고 너무 짧거나 긴 경로만 범위 안으로 둔다(cometLength).
  // 2026-09에는 비율 때문에 경로마다 길이가 들쭉날쭉하다는 피드백으로 고정 길이를 썼다. 범위를 둬서 그 문제를 막는다.
  const trailLength = cometLength(totalDistance);
  const headX = useDerivedValue(() => pointAtDistance(targetDistance.value, projected, cumulative)?.x ?? 0);
  const headY = useDerivedValue(() => pointAtDistance(targetDistance.value, projected, cumulative)?.y ?? 0);
  const headCenter = useDerivedValue(() => vec(headX.value, headY.value));
  // 완주(progress===1) 시점에 잔광·머리 → 마무리 층으로 바뀐다. 매 프레임 바뀌는 값이
  // 아니라 두 상태 사이 전환이라, 엘리먼트를 마운트/언마운트하는 대신(그러면 React
  // 리렌더가 다시 필요해진다) opacity로 켜고 끈다 — 항상 같은 엘리먼트 트리를 유지.
  const runningOpacity = useDerivedValue<number>(() => (progress.value >= 1 ? 0 : 1));
  const completeOpacity = useDerivedValue<number>(() => (progress.value >= 1 ? 1 : 0));

  // §6-2 마무리(2026-11-30): 끝점에 닿으면 빛이 경로를 거꾸로 훑으며 밝아지고 끝점에서
  // 빛 고리가 한 번 퍼진다. 정지 상태(재생 전·재생 끝)는 마무리가 끝난 모습이다.
  const holdSeconds = useDerivedValue(() => playing ? Math.max(0, elapsed.value - DRAW_SECONDS) : HOLD_SECONDS, [playing]);
  const ending = useDerivedValue(() => lightRunnerEnding(holdSeconds.value));
  const brightStart = useDerivedValue(() => (progress.value >= 1 ? ending.value.front : 1));
  const sweepOpacity = useDerivedValue(() => (progress.value >= 1 && ending.value.front > 0.001 ? 1 : 0));
  const sweepX = useDerivedValue(() => pointAtDistance(totalDistance * brightStart.value, projected, cumulative)?.x ?? 0);
  const sweepY = useDerivedValue(() => pointAtDistance(totalDistance * brightStart.value, projected, cumulative)?.y ?? 0);
  const sweepCenter = useDerivedValue(() => vec(sweepX.value, sweepY.value));
  const ringRadius = useDerivedValue(() => lightRunnerRing(ending.value.ring).radius);
  const ringOpacity = useDerivedValue(() => (progress.value >= 1 ? lightRunnerRing(ending.value.ring).opacity : 0));
  const endPoint = projected[projected.length - 1] ?? { x: 0, y: 0 };
  const headColors = [withAlpha(coreColor, 0.75), withAlpha(light.glow, 0.45), withAlpha(light.glow, 0)];
  const sweepColors = [withAlpha(coreColor, 0.6), withAlpha(light.glow, 0.36), withAlpha(light.glow, 0)];

  // 시안(2026-12-01 현수 확인): 지나온 길은 가는 중심 선과 옅은 빛 세 겹으로 은은하게 남기고,
  // 혜성 꼬리와 머리만 밝게 한다. 빛은 보통 합성이라 밝은 배경에서도 선 둘레에 빛 색이 옅게 남는다.
  // §6-2 시작 상태는 빈 화면이라 아직 지나지 않은 경로는 그리지 않는다. 수치는 LIGHT_RUNNER(영상과 같음).
  // 지나온 길은 머리까지 깔고, 그 위에 혜성 꼬리를 겹쳐 쌓는다(cometLayer). 완주 뒤에는 아직 밝아지지 않은 앞부분이다.
  // 빛을 모두 먼저 깔고 중심 선을 그 위에 그린다. 빛이 선 위에 오면 보통 합성이라 선이 분홍빛으로 탁해진다(2026-12-02).
  const trailEnd = useDerivedValue(() => progress.value >= 1 ? brightStart.value : progress.value);
  const cometStart = useDerivedValue(() => totalDistance > 0 ? Math.max(0, targetDistance.value - trailLength) / totalDistance : 0);
  const tintOpacity = useDerivedValue(() => runningOpacity.value * LIGHT_RUNNER.cometCoreTint);
  const trailGlow = glowLayers(LIGHT_RUNNER.trailWidth * widthScale, LIGHT_RUNNER.trailGlowStrength);
  const finishGlow = glowLayers(LIGHT_RUNNER.finishGlowWidth * widthScale, LIGHT_RUNNER.finishGlowStrength);
  const stroke = { style: 'stroke', strokeCap: 'round', strokeJoin: 'round' } as const;

  return (
    <Group>
      {/* 지나온 길과 최근 잔광(머리 쪽으로 굵고 밝아지는 혜성 꼬리): 빛 → 중심 선 → 선 위 가산 순서 */}
      {trailGlow.map((layer, i) => (
        <Path key={`trail-glow-${i}`} path={fullPath} start={0} end={trailEnd} {...stroke} strokeWidth={layer.width}
          color={withAlpha(light.glow, layer.opacity)} />
      ))}
      {Array.from({ length: LIGHT_RUNNER.cometSegments }, (_, index) => (
        <CometGlow key={`comet-glow-${index}`} index={index} targetDistance={targetDistance} totalDistance={totalDistance}
          length={trailLength} fullPath={fullPath} glowColor={light.glow} widthScale={widthScale} visible={runningOpacity} />
      ))}
      <Path path={fullPath} start={0} end={trailEnd} {...stroke} strokeWidth={LIGHT_RUNNER.trailWidth * widthScale}
        color={withAlpha(coreColor, LIGHT_RUNNER.trailOpacity)} />
      {Array.from({ length: LIGHT_RUNNER.cometSegments }, (_, index) => (
        <CometCore key={`comet-core-${index}`} index={index} targetDistance={targetDistance} totalDistance={totalDistance}
          length={trailLength} fullPath={fullPath} color={coreColor} widthScale={widthScale} visible={runningOpacity} />
      ))}
      <Path path={fullPath} start={cometStart} end={progress} {...stroke} strokeWidth={LIGHT_RUNNER.trailWidth * widthScale}
        color={light.glow} opacity={tintOpacity} blendMode="plus" />
      {/* 마무리: 거꾸로 훑으며 밝아지는 선. 훑기가 끝나면 경로 전체가 밝다. */}
      {finishGlow.map((layer, i) => (
        <Path key={`finish-glow-${i}`} path={fullPath} start={brightStart} end={1} {...stroke} strokeWidth={layer.width}
          color={withAlpha(light.glow, layer.opacity)} opacity={completeOpacity} />
      ))}
      <Path path={fullPath} start={brightStart} end={1} {...stroke} strokeWidth={LIGHT_RUNNER.finishWidth * widthScale}
        color={withAlpha(coreColor, LIGHT_RUNNER.finishOpacity)} opacity={completeOpacity} />
      {/* 머리: 테두리 없이 가장자리로 갈수록 사라지는 작은 빛 번짐 */}
      <Circle cx={headX} cy={headY} r={LIGHT_RUNNER.headRadius * widthScale} opacity={runningOpacity} blendMode="plus">
        <RadialGradient c={headCenter} r={LIGHT_RUNNER.headRadius * widthScale} colors={headColors} positions={[0, 0.35, 1]} />
      </Circle>
      <Circle cx={sweepX} cy={sweepY} r={LIGHT_RUNNER.sweepHeadRadius * widthScale} opacity={sweepOpacity} blendMode="plus">
        <RadialGradient c={sweepCenter} r={LIGHT_RUNNER.sweepHeadRadius * widthScale} colors={sweepColors} positions={[0, 0.35, 1]} />
      </Circle>
      <Circle cx={endPoint.x} cy={endPoint.y} r={ringRadius} style="stroke" strokeWidth={LIGHT_RUNNER.ringWidth}
        color={light.glow} opacity={ringOpacity} />
      <Circle cx={endPoint.x} cy={endPoint.y} r={LIGHT_RUNNER.endDotRadius * widthScale} color={coreColor} opacity={completeOpacity} />
    </Group>
  );
});

// 혜성 꼬리의 한 겹. 겹마다 자식 컴포넌트로 둬 훅 호출 수를 고정한다. 빛(CometGlow)과 중심 선(CometCore)을 따로 둬서
// 모든 겹의 빛을 먼저 깔고 선을 그 위에 그린다. 겹은 index번째 조각의 시작에서 머리까지이고, 쌓여서 머리 쪽이 굵고 밝아진다.
// 세기는 색이 아니라 opacity로 줘서 아주 옅은 겹도 반올림되지 않게 한다.
type CometLayerProps = {
  index: number; targetDistance: SharedValue<number>; totalDistance: number; length: number; fullPath: ReturnType<typeof skPath>;
  widthScale: number; visible: SharedValue<number>;
};

function useCometRange(index: number, targetDistance: SharedValue<number>, totalDistance: number, length: number) {
  const start = useDerivedValue(() => totalDistance > 0 ? cometSegment(index, targetDistance.value, length).start / totalDistance : 0, [index, totalDistance, length]);
  const end = useDerivedValue(() => totalDistance > 0 ? targetDistance.value / totalDistance : 0, [totalDistance]);
  return { start, end };
}

const CometGlow = memo(function CometGlow({ index, targetDistance, totalDistance, length, fullPath, glowColor, widthScale, visible }:
  CometLayerProps & { glowColor: string }) {
  const layer = cometLayer(index, 0, length, widthScale);
  const { start, end } = useCometRange(index, targetDistance, totalDistance, length);
  const glowWidths = glowLayers(layer.glowWidth * widthScale, 1).map((g) => g.width);
  const [wide, mid, near] = layer.glowOpacities;
  const wideOpacity = useDerivedValue(() => visible.value * wide, [wide]);
  const midOpacity = useDerivedValue(() => visible.value * mid, [mid]);
  const nearOpacity = useDerivedValue(() => visible.value * near, [near]);
  const glowOpacities = [wideOpacity, midOpacity, nearOpacity];
  return (
    <Group>
      {glowWidths.map((width, i) => (
        <Path key={i} path={fullPath} start={start} end={end} style="stroke" strokeWidth={width} strokeCap="round" strokeJoin="round"
          color={glowColor} opacity={glowOpacities[i]} />
      ))}
    </Group>
  );
});

const CometCore = memo(function CometCore({ index, targetDistance, totalDistance, length, fullPath, color, widthScale, visible }:
  CometLayerProps & { color: string }) {
  const layer = cometLayer(index, 0, length, widthScale);
  const { start, end } = useCometRange(index, targetDistance, totalDistance, length);
  const opacity = useDerivedValue(() => visible.value * layer.opacity, [layer.opacity]);
  return (
    <Path path={fullPath} start={start} end={end} style="stroke" strokeWidth={layer.width * widthScale}
      strokeCap="round" strokeJoin="round" color={color} opacity={opacity} />
  );
});

// 불꽃, 발자국, 메추리 효과. 다른 프리셋과 같은 UI 스레드 시계를 쓰고, 그리기는 preset-candidates.tsx에 있다.
const CandidateRunner = memo(function CandidateRunner({ preset, projected, cumulative, totalDistance, recordDistanceMeters,
  videoRate, isInteracting, playing, onProgressSample, lineStyle }: {
  preset: CandidatePreset; projected: CanvasPoint[]; cumulative: number[]; totalDistance: number; recordDistanceMeters: number;
  videoRate?: boolean; isInteracting: boolean; playing: boolean; onProgressSample: (progress: number) => void;
  lineStyle: ReturnType<typeof resolveRouteStyle>;
}) {
  const { progress, elapsed } = useUIThreadClock(isInteracting, playing, onProgressSample, videoRate);
  return <CandidatePresetLayer preset={preset} projected={projected} cumulative={cumulative} totalDistance={totalDistance}
    progress={progress} elapsed={elapsed} playing={playing} drawSeconds={DRAW_SECONDS} holdSeconds={HOLD_SECONDS}
    lineColor={lineStyle.color} widthScale={lineStyle.widthScale} recordDistanceMeters={recordDistanceMeters} />;
});

// 각 구간을 자식 컴포넌트로 둬 훅 호출 수를 고정하고 긴 기록도 끝까지 그린다.
// §6-3(2026-11-30): 그리는 중인 구간은 흐리게 흐르고, 경계를 지나면 그 구간이 밝아지며 빛이
// 잠깐 번졌다가 가라앉는다. 마지막 구간이 켜지면 켜진 구간 전체가 한 번 더 밝아진다.
// clock은 재생 시계(초), hold는 완주 뒤 경과(초, 완주 전 음수). 연출 값은 segmentLightingState.
// 시안(2026-12-01): 켜지기 전에는 흐린 가는 선, 켜지면 굵고 밝은 선에 옅은 빛 세 겹이 번진다.
// 빛 세기는 켜지는 순간 번쩍이고(flash) 완주 때 한 번 더 밝아진다(pulse). 빛은 보통 합성이라 밝은 배경에서도 보인다.
const SEGMENT_GLOW_MAX = SEGMENT_LIGHT.glowStrength * (1 + SEGMENT_LIGHT.flashBoost) * (1 + SEGMENT_LIGHT.pulseBoost);
const SegmentStroke = memo(function SegmentStroke({ progress, clock, hold, start, finish, fullPath, lineStyle, glowColor, coreColor }: {
  progress: SharedValue<number>; clock: SharedValue<number>; hold: SharedValue<number>; start: number; finish: number;
  fullPath: ReturnType<typeof skPath>; lineStyle: ReturnType<typeof resolveRouteStyle>; glowColor: string; coreColor: string;
}) {
  const end = useDerivedValue(() => Math.max(start, Math.min(progress.value, finish)), [start, finish]);
  const state = useDerivedValue(() => segmentLightingState(clock.value - finish * DRAW_SECONDS, hold.value), [finish]);
  const opacity = useDerivedValue(() => SEGMENT_LIGHT.lineOpacity + (SEGMENT_LIGHT.lineOpacityOn - SEGMENT_LIGHT.lineOpacity) * state.value.on);
  const width = useDerivedValue(() => (SEGMENT_LIGHT.lineWidth + (SEGMENT_LIGHT.lineWidthOn - SEGMENT_LIGHT.lineWidth) * state.value.on)
    * lineStyle.widthScale, [lineStyle.widthScale]);
  // 빛 겹의 색에는 최대 세기의 불투명도를 넣고, 지금 세기는 opacity(0~1)로 나눠 곱한다.
  const glowOpacity = useDerivedValue(() => state.value.lit
    ? SEGMENT_LIGHT.glowStrength * state.value.glow * state.value.on / SEGMENT_GLOW_MAX : 0);
  const glow = glowLayers(SEGMENT_LIGHT.glowWidth * lineStyle.widthScale, SEGMENT_GLOW_MAX);
  return <Group>
    {glow.map((layer, i) => <Path key={i} path={fullPath} start={start} end={end} style="stroke" strokeWidth={layer.width}
      strokeCap="round" strokeJoin="round" color={withAlpha(glowColor, layer.opacity)} opacity={glowOpacity} />)}
    <Path path={fullPath} start={start} end={end} style="stroke" strokeWidth={width}
      strokeCap="round" strokeJoin="round" opacity={opacity} color={coreColor} />
  </Group>;
});

// 경계 점(밝은 점 하나와 은은한 빛)과 km 글자. 글자는 경로의 회전·크기 변형을 그 자리에서
// 되돌려 늘 똑바로, 같은 크기로 보인다(영상은 좌표에만 변형을 적용하고 글자는 똑바로 그린다).
const SegmentBoundary = memo(function SegmentBoundary({ clock, hold, finish, point, label, isFinish, colors, widthScale,
  font, routeScale, routeRotationDeg }: {
  clock: SharedValue<number>; hold: SharedValue<number>; finish: number; point: CanvasPoint; label: string | null;
  isFinish: boolean; colors: { glow: string; core: string }; widthScale: number; font: SkFont | null;
  routeScale: SharedValue<number>; routeRotationDeg: SharedValue<number>;
}) {
  const size = segmentMarkerSize(widthScale);
  const state = useDerivedValue(() => segmentLightingState(clock.value - finish * DRAW_SECONDS, hold.value), [finish]);
  const opacity = useDerivedValue(() => state.value.lit ? 1 : 0);
  const coreRadius = useDerivedValue(() => (isFinish ? size.finishCoreRadius : size.coreRadius) * state.value.pop,
    [isFinish, size.coreRadius, size.finishCoreRadius]);
  const glowRadius = useDerivedValue(() => (isFinish ? size.finishGlowRadius : size.glowRadius) * state.value.pop,
    [isFinish, size.glowRadius, size.finishGlowRadius]);
  const labelTransform = useDerivedValue(() => [
    { translateX: point.x },
    { translateY: point.y },
    { scale: 1 / Math.max(0.01, routeScale.value) },
    { rotate: (-routeRotationDeg.value * Math.PI) / 180 },
    { translateX: SEGMENT_LIGHT.labelOffsetX },
    { translateY: SEGMENT_LIGHT.labelOffsetY },
    { scale: state.value.big ? 1 : SEGMENT_LIGHT.labelSmallSize / SEGMENT_LIGHT.labelBigSize },
  ], [point.x, point.y]);
  const labelOpacity = useDerivedValue(() => state.value.lit ? (state.value.big ? 1 : SEGMENT_LIGHT.labelSmallOpacity) : 0);
  return <>
    <Group opacity={opacity}>
      <SegmentGlowMarker point={point} glowColor={colors.glow} coreColor={colors.core} coreRadius={coreRadius} glowRadius={glowRadius}
        glowOpacity={isFinish ? SEGMENT_LIGHT.finishGlowOpacity : SEGMENT_LIGHT.markerGlowOpacity} />
    </Group>
    {label && font && <Group transform={labelTransform} opacity={labelOpacity}>
      <SkiaText x={0} y={0} text={label} font={font} color="#FFFFFF">
        <Shadow dx={0} dy={0} blur={8} color="rgba(0,0,0,0.6)" />
      </SkiaText>
    </Group>}
  </>;
});

// 그려지는 선 끝(머리). 끝으로 갈수록 조금씩 밝아지고 둘레는 가장자리 없이 사라지는 작은 빛.
const SegmentHeadTip = memo(function SegmentHeadTip({ index, targetDistance, totalDistance, fullPath, color, widthScale, visible }: {
  index: number; targetDistance: SharedValue<number>; totalDistance: number; fullPath: ReturnType<typeof skPath>;
  color: string; widthScale: number; visible: SharedValue<number>;
}) {
  const layer = segmentHeadTipLayer(index);
  const start = useDerivedValue(() => totalDistance > 0 ? Math.max(0, targetDistance.value - layer.back) / totalDistance : 0,
    [layer.back, totalDistance]);
  const end = useDerivedValue(() => totalDistance > 0 ? targetDistance.value / totalDistance : 0, [totalDistance]);
  const opacity = useDerivedValue(() => visible.value * layer.opacity, [layer.opacity]);
  return <Path path={fullPath} start={start} end={end} style="stroke" strokeWidth={layer.width * widthScale}
    strokeCap="round" strokeJoin="round" color={color} opacity={opacity} />;
});

const SegmentLayer = memo(function SegmentLayer({ projected, cumulative, totalDistance, recordDistanceMeters,
  fullPath, videoRate, isInteracting, playing, onProgressSample, lineStyle, routeScale, routeRotationDeg, kmLabels }: {
  projected: CanvasPoint[]; cumulative: number[]; totalDistance: number; recordDistanceMeters: number;
  fullPath: ReturnType<typeof skPath>; videoRate?: boolean; isInteracting: boolean; playing: boolean;
  onProgressSample: (progress: number) => void; lineStyle: ReturnType<typeof resolveRouteStyle>;
  routeScale: SharedValue<number>; routeRotationDeg: SharedValue<number>; kmLabels: boolean;
}) {
  const { progress, elapsed } = useUIThreadClock(isInteracting, playing, onProgressSample, videoRate);
  // 정지 상태(재생 전·재생 끝)는 연출이 모두 끝난 모습이다.
  const clock = useDerivedValue(() => playing ? elapsed.value : CYCLE_SECONDS, [playing]);
  const hold = useDerivedValue(() => clock.value - DRAW_SECONDS);
  const targetDistance = useDerivedValue(() => totalDistance * progress.value);
  const running = useDerivedValue<number>(() => (progress.value >= 1 ? 0 : 1));
  const headX = useDerivedValue(() => pointAtDistance(targetDistance.value, projected, cumulative)?.x ?? 0);
  const headY = useDerivedValue(() => pointAtDistance(targetDistance.value, projected, cumulative)?.y ?? 0);
  const headCenter = useDerivedValue(() => vec(headX.value, headY.value));
  const colors = useMemo(() => segmentLightColors(lineStyle.color), [lineStyle.color]);
  const font = useSegmentLabelFont(true);
  const bounds = useMemo(() => lightingSegments(recordDistanceMeters), [recordDistanceMeters]);
  const markers = useMemo(() => bounds.map(bound => pointAtDistance(bound.endFraction * totalDistance, projected, cumulative)),
    [bounds, totalDistance, projected, cumulative]);
  if (totalDistance <= 0) return null;
  const headRadius = SEGMENT_LIGHT.headGlowRadius * lineStyle.widthScale;
  const headColors = [withAlpha(colors.core, 0.55), withAlpha(colors.glow, 0.3), withAlpha(colors.glow, 0.09), withAlpha(colors.glow, 0)];
  return <Group>
    <Path path={fullPath} style="stroke" strokeWidth={SEGMENT_LIGHT.ghostWidth * lineStyle.widthScale} strokeCap="round" strokeJoin="round"
      color={withAlpha('#FFFFFF', SEGMENT_LIGHT.ghostOpacity)} />
    {bounds.map((bound, index) => <SegmentStroke key={index} progress={progress} clock={clock} hold={hold}
      start={bound.startFraction} finish={bound.endFraction} fullPath={fullPath}
      lineStyle={lineStyle} glowColor={colors.glow} coreColor={colors.core} />)}
    {Array.from({ length: SEGMENT_LIGHT.headTipParts }, (_, index) => <SegmentHeadTip key={index} index={index}
      targetDistance={targetDistance} totalDistance={totalDistance} fullPath={fullPath} color={colors.core}
      widthScale={lineStyle.widthScale} visible={running} />)}
    <Circle cx={headX} cy={headY} r={headRadius} opacity={running} blendMode="plus">
      <RadialGradient c={headCenter} r={headRadius} colors={headColors} positions={[0, 0.2, 0.55, 1]} />
    </Circle>
    <Circle cx={headX} cy={headY} r={SEGMENT_LIGHT.headDotRadius * lineStyle.widthScale} color={colors.core} opacity={running} />
    {/* 다음 구간의 선이 이미 켜진 경계 점을 덮지 않도록 마지막에 표시한다. */}
    {bounds.map((bound, index) => markers[index] && <SegmentBoundary key={index} clock={clock} hold={hold}
      finish={bound.endFraction} point={markers[index]!} isFinish={index === bounds.length - 1}
      label={!kmLabels || index === bounds.length - 1 ? null : segmentLabel(bound.endMeters)} colors={colors}
      widthScale={lineStyle.widthScale} font={font} routeScale={routeScale} routeRotationDeg={routeRotationDeg} />)}
  </Group>;
});

// §7-1: 인스타 스토리 UI가 가리는 상하단. 기본 숨김, 편집 화면의 토글 버튼으로만 켠다
// (실기기 피드백 2026-09: 항상 떠 있으면 채움이든 점선이든 거슬린다는 지적 — 필요할
// 때만 눌러서 확인하는 것으로 바꿨다). 결과물엔 어차피 안 나온다.
//
// 경계선뿐 아니라 실제 인스타 스토리 UI(프로필·닫기, 답장 입력창) 모양을 점선
// 아웃라인으로 흉내 내서, 막연히 "위아래 몇 %"가 아니라 뭐가 거기 있는지 보여준다.
function SafeAreaGuide() {
  const topY = CANVAS_HEIGHT * SAFE_AREA_TOP_RATIO;
  const bottomY = CANVAS_HEIGHT * (1 - SAFE_AREA_BOTTOM_RATIO);
  const stroke = 'rgba(255,140,90,0.95)';
  const strokeWidth = 4;
  const dash = '10,8';
  const commonProps = { stroke, strokeWidth, strokeDasharray: dash, fill: 'none' as const };

  // 실기기 피드백(2026-09-02): 밝은 배경 사진 위에서 점선이 흐려 보였다 — 각인
  // 텍스트(glowText)와 같은 방식으로, 굵은 검정 아웃라인을 먼저 깔고 그 위에 밝은
  // 점선을 겹쳐서 배경 밝기와 무관하게 항상 또렷하게 보이도록 했다.
  const backerProps = {
    stroke: 'rgba(11,13,16,0.85)',
    strokeWidth: strokeWidth + 3,
    strokeDasharray: dash,
    fill: 'none' as const,
  };

  const avatarCx = 70;
  const avatarCy = 68;
  const avatarR = 28;

  const closeCx = CANVAS_WIDTH - 60;
  const closeCy = avatarCy;
  const closeR = 16;

  const replyWidth = CANVAS_WIDTH - 220;
  const replyHeight = 76;
  const replyX = (CANVAS_WIDTH - replyWidth) / 2;
  const replyY = CANVAS_HEIGHT - 140;

  return (
    <>
      {/* 경계선 — 정확한 안전 영역 기준선 */}
      <Line x1={0} y1={topY} x2={CANVAS_WIDTH} y2={topY} {...backerProps} />
      <Line x1={0} y1={topY} x2={CANVAS_WIDTH} y2={topY} {...commonProps} />
      <Line x1={0} y1={bottomY} x2={CANVAS_WIDTH} y2={bottomY} {...backerProps} />
      <Line x1={0} y1={bottomY} x2={CANVAS_WIDTH} y2={bottomY} {...commonProps} />

      {/* 상단 — 프로필(아바타+이름 바)과 닫기 버튼 자리 */}
      <SvgCircle cx={avatarCx} cy={avatarCy} r={avatarR} {...backerProps} />
      <SvgCircle cx={avatarCx} cy={avatarCy} r={avatarR} {...commonProps} />
      <SvgRect
        x={avatarCx + avatarR + 18}
        y={avatarCy - 15}
        width={240}
        height={30}
        rx={15}
        {...backerProps}
      />
      <SvgRect
        x={avatarCx + avatarR + 18}
        y={avatarCy - 15}
        width={240}
        height={30}
        rx={15}
        {...commonProps}
      />
      <SvgCircle cx={closeCx} cy={closeCy} r={closeR} {...backerProps} />
      <SvgCircle cx={closeCx} cy={closeCy} r={closeR} {...commonProps} />
      <Line
        x1={closeCx - 8}
        y1={closeCy - 8}
        x2={closeCx + 8}
        y2={closeCy + 8}
        stroke={backerProps.stroke}
        strokeWidth={backerProps.strokeWidth}
      />
      <Line
        x1={closeCx - 8}
        y1={closeCy - 8}
        x2={closeCx + 8}
        y2={closeCy + 8}
        stroke={stroke}
        strokeWidth={strokeWidth}
      />
      <Line
        x1={closeCx + 8}
        y1={closeCy - 8}
        x2={closeCx - 8}
        y2={closeCy + 8}
        stroke={backerProps.stroke}
        strokeWidth={backerProps.strokeWidth}
      />
      <Line
        x1={closeCx + 8}
        y1={closeCy - 8}
        x2={closeCx - 8}
        y2={closeCy + 8}
        stroke={stroke}
        strokeWidth={strokeWidth}
      />

      {/* 하단 — 답장 입력창 자리 */}
      <SvgRect x={replyX} y={replyY} width={replyWidth} height={replyHeight} rx={replyHeight / 2} {...backerProps} />
      <SvgRect x={replyX} y={replyY} width={replyWidth} height={replyHeight} rx={replyHeight / 2} {...commonProps} />
    </>
  );
}

/** 숫자 크게 + 단위 작게(예: "5.23"+" km")처럼 한 줄을 서로 다른 크기로 이어 그릴 때 쓴다. */
type StampTextPart = { text: string; size: number };

type StampTextDescriptor = {
  key: string;
  x: number;
  y: number;
  /** 대표 크기 — 윤곽선 두께·바운즈 추정에 쓴다. parts가 있으면 그중 가장 큰 값. */
  size: number;
  family: string;
  /** 순수 텍스트(바운즈 폭 추정 폴백용) — parts가 있으면 부분 텍스트를 이어붙인 것과 같다. */
  text: string;
  anchor: 'start' | 'middle' | 'end';
  /** 있으면 이 부분들을 각각 다른 크기로 한 줄에 이어 그린다(숫자+단위 등). 없으면 text 전체를 size로. */
  parts?: StampTextPart[];
  /** 실물 사진 참고(2026-09-02): "TIME"·"08.21" 같은 라벨/날짜는 값보다 흐리게 — 카드·분할·
   * 격자 프리셋에서 라벨과 값을 구분하는 데 쓴다. row/hero/stack엔 없음(전부 밝은 톤). */
  muted?: boolean;
  /** 프리셋과 상관없이 옅은 그림자로 그린다. 자유 문구가 쓴다. */
  softShadow?: boolean;
  color?: string;
  contrastColor?: string;
};

/** 카드·격자 프리셋의 통계 칸 위 라벨. */
const STAT_LABEL: Record<StampItem, string> = {
  distance: 'DIST',
  time: 'TIME',
  pace: 'PACE',
  heartRate: 'BPM',
  date: 'DATE',
  place: 'PLACE',
};

/** 카드 프리셋의 배경, 격자 프리셋의 구분선처럼 텍스트가 아닌 도형. */
type StampRectDescriptor = {
  key: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rx: number;
  /** 'glass' 프리셋의 옅은 테두리 등 — 없으면 안 그린다. */
  stroke?: string;
  /** 기본은 어두운 카드 채움(card/glass 배경). 구분선(bar/line)·레일 선(rail)처럼
   * 다른 색이 필요하면 지정한다. */
  fill?: string;
};

// "5.23km" → "5.23"(큰 숫자) + " km"(작은 단위), "5'42\"/km" → "5'42\"" + " /km"처럼
// 끝의 단위 글자를 작게 떼어 그린다 — "28:14"·"08.21"처럼 끝에 글자가 없으면 그대로 둔다.
// 실물 사진 참고(2026-09-02): 히어로 숫자를 캡션 위 큰 숫자 + 옆에 작은 단위로 바꿔 달라는
// 요청.
function splitHeroValue(text: string, size: number): StampTextPart[] {
  const m = text.match(/^(.*?)(\/?[a-zA-Z%]+)$/);
  if (!m || !m[1]) return [{ text, size }];
  return [
    { text: m[1], size },
    { text: ` ${m[2]}`, size: size * 0.42 },
  ];
}

// route-rendering FRD §7: 넷을 다 새긴다, 심박은 데이터 있을 때만, 항목별로 끈다.
// §7-3: "항상"은 진행률 카운트업, "완성 후만"은 정지 구간에만. 거리는 기록된 총 거리 기준.
//
// StampLayerSvg(그리기)와 computeStampBounds(탭 히트테스트·선택 박스)가 같은 좌표
// 계산을 나눠 갖고 있으면 둘이 조용히 어긋나기 쉬워서, 실제 위치·크기 계산은 여기
// 한 곳에만 두고 둘 다 이 함수를 부른다(2026-09-02, 각인 탭-선택 기능 추가하며 분리).
//
// 스토리형 편집(2026-10-04)부터 문구는 인스타처럼 화면에 바로 쓰는 글자다. 러닝 데이터 프리셋과
// 상관없고 여러 개다. 프리셋 배치(stampLayoutPass)는 문구 없이 돌리고, 문구는 화면 가운데를
// 기준으로 하나씩 놓는다(freeCaptionNodes). 옛 저장분은 문구가 프리셋 안에 있던 모습 그대로
// 그린다. 보관함 썸네일이 바뀌지 않게 하려는 것이다. RouteRendererModule.swift drawStamps도 같다.
type StampPart = 'all' | 'items' | 'caption';
type StampDescriptorOptions = {
  part?: StampPart;
  /** 편집 화면은 끄는 동안 레이어를 통째로 옮긴다(SharedValue). 그때는 러닝 데이터 자리를 0으로 계산한다. */
  zeroOffsets?: boolean;
  /** 이 문구만. zeroOffsets면 이 문구도 자리를 0으로 계산한다(끌고 있는 문구). */
  captionId?: string;
  /** 이 문구들은 빼고. 끌고 있거나 고쳐 쓰고 있는 문구다. */
  excludeCaptionIds?: string[];
};
const ZERO_OFFSET = { x: 0, y: 0 };
const EMPTY_STAMP = { texts: [] as StampTextDescriptor[], rects: [] as StampRectDescriptor[] };
const isCaptionNode = (node: StampTextDescriptor) => node.key.startsWith('caption-');

function rawStampLayoutDescriptors(
  run: RunRecord,
  config: StampConfig,
  progressFraction: number,
  paceSeconds = run.averagePaceSecPerKm,
  { part = 'all', zeroOffsets = false, captionId, excludeCaptionIds }: StampDescriptorOptions = {}
): { texts: StampTextDescriptor[]; rects: StampRectDescriptor[] } {
  const wantItems = part !== 'caption' && !config.hidden;
  const wantCaption = part !== 'items';
  const itemPosition = zeroOffsets ? ZERO_OFFSET : config.position;
  if (!isFreeCaption(config)) {
    const all = stampLayoutPass(run, { ...config, position: itemPosition }, progressFraction, paceSeconds);
    return {
      texts: all.texts.filter(node => isCaptionNode(node) ? wantCaption : wantItems),
      rects: wantItems ? all.rects : [],
    };
  }
  const items = wantItems
    ? stampLayoutPass(run, { ...config, caption: '', position: itemPosition }, progressFraction, paceSeconds)
    : EMPTY_STAMP;
  const captions = !wantCaption ? [] : captionItems(config)
    .filter(item => (captionId === undefined || item.id === captionId) && !excludeCaptionIds?.includes(item.id));
  const captionTexts = captions.flatMap(item =>
    freeCaptionNodes(item, zeroOffsets && captionId !== undefined));
  return { texts: [...items.texts, ...captionTexts], rects: items.rects };
}

// 모든 렌더링과 선택 영역이 같은 폰트·색을 받는다. 값이 없으면 옛 저장분 그대로다.
export function stampLayoutDescriptors(...args: Parameters<typeof rawStampLayoutDescriptors>) {
  const config = args[1];
  const layout = rawStampLayoutDescriptors(...args);
  return {
    texts: layout.texts.map(node => ({ ...node,
      family: resolveStampFont(config.font, node.family),
      color: resolveStampColor(config.textColor), contrastColor: textContrastColor(config.textColor),
    })),
    rects: config.textColor !== 'black' ? layout.rects : layout.rects.map(rect =>
      rect.key === 'glass-bg' ? { ...rect, fill: 'rgba(255,255,255,0.72)', stroke: 'rgba(0,0,0,0.14)' }
        : rect.key === 'divider' ? { ...rect, fill: 'rgba(0,0,0,0.28)' } : rect),
  };
}

// 문구 하나. 가운데 정렬이고, 여러 줄이면 줄 묶음의 가운데가 자리에 온다. 줄의 시각적 가운데는
// 기준선보다 글자 크기의 0.35배 위로 본다. Swift drawFreeCaptions와 같은 식이다.
function freeCaptionNodes(item: CaptionItem, zeroOffset: boolean): StampTextDescriptor[] {
  // 자유 문구는 러닝 데이터의 옛 표시 모드와 무관하게 클립 내내 보인다.
  const text = normalizeCaption(item.text);
  if (!text.trim()) return [];
  const { size, lineHeight } = freeCaptionMetrics(item.scale);
  const lines = freeCaptionLines(text, item.scale);
  const offset = zeroOffset ? ZERO_OFFSET : item.offset;
  const centerX = CANVAS_WIDTH / 2 + offset.x;
  const top = CANVAS_HEIGHT / 2 + offset.y - (lines.length * lineHeight) / 2;
  return lines.map((line, i) => ({
    key: `caption-${item.id}-${i}`,
    x: centerX,
    y: top + (i + 0.5) * lineHeight + size * 0.35,
    size,
    family: 'NotoSansKR_700Bold',
    text: line,
    anchor: 'middle',
    softShadow: true,
  }));
}

/**
 * 옛 저장분의 문구를 화면에 바로 쓰는 문구로 바꾼다. 프리셋이 놓았던 자리와 크기 근처에 둔다.
 * 글꼴만 문구 글꼴로 바뀐다(2026-10-04 사용자 결정). 편집 화면에 들어올 때 한 번 부른다.
 */
export function migrateLegacyCaption(run: RunRecord | null, config: StampConfig): StampConfig {
  if (config.captions) return config;
  const clean = { ...config, caption: '', captionOffset: undefined, captionScale: undefined };
  // 개발 중 쓰던 문구 하나짜리 형식.
  if (config.captionOffset !== undefined) return { ...clean, captions: captionItems(config) };
  const text = normalizeCaption(config.caption ?? '');
  if (!run || !text.trim()) return { ...clean, captions: [] };
  // 숨김 모드도 문구 내용을 버리지 않도록 표시 여부와 배치 계산을 분리한다.
  const old = stampLayoutPass(run, { ...config, mode: 'always' }, 1).texts.filter(isCaptionNode);
  if (old.length === 0) return { ...clean, captions: [] };
  const { left, right, top, bottom } = envelopeOf(stampNodeBoxes(old, [], false));
  const scale = Math.min(3, Math.max(1 / 3, old[0].size / freeCaptionMetrics(1).size));
  return {
    ...clean,
    captions: [{
      id: 'caption-0',
      text: config.caption,
      offset: { x: (left + right) / 2 - CANVAS_WIDTH / 2, y: (top + bottom) / 2 - CANVAS_HEIGHT / 2 },
      scale,
    }],
  };
}

function stampLayoutPass(
  run: RunRecord,
  config: StampConfig,
  progressFraction: number,
  paceSeconds = run.averagePaceSecPerKm
): { texts: StampTextDescriptor[]; rects: StampRectDescriptor[] } {
  const isComplete = progressFraction >= 1;
  if (config.mode === 'hidden') return { texts: [], rects: [] };
  if (config.mode === 'after' && !isComplete) return { texts: [], rects: [] };

  if (config.layout === 'volt') {
    const s = config.scale ?? 1;
    const left = CANVAS_WIDTH / 2 - 420 * s + config.position.x;
    const top = CANVAS_HEIGHT * (1 - SAFE_AREA_BOTTOM_RATIO) - 300 * s + config.position.y;
    const texts: StampTextDescriptor[] = [];
    VOLT_METRICS.forEach(({ id, label }, index) => {
      if (config.enabled?.[id] === false) return;
      const x = left + (index % 3) * 290 * s;
      const y = top + Math.floor(index / 3) * 150 * s;
      const text = voltMetricValue(run, id);
      const size = Math.min(62, 260 / Math.max(1, estimateStampTextWidth(text, 1))) * s;
      texts.push({ key: `volt-label-${id}`, x, y, size: 29 * s, family: 'NotoSansKR_500Medium', text: label, anchor: 'start', muted: true });
      texts.push({ key: `volt-value-${id}`, x, y: y + 70 * s, size, family: 'SpaceGrotesk_700Bold', text, parts: splitHeroValue(text, size), anchor: 'start' });
    });
    const fill = `${resolveStampColor(config.textColor)}38`;
    const rects: StampRectDescriptor[] = texts.length ? [-55, 255].map((offset, index) => ({
      key: `volt-divider-${index}`, x: left, y: top + offset * s, width: 840 * s, height: 2 * s, rx: 0, fill,
    })) : [];
    return { texts, rects };
  }

  const enabled = config.enabled ?? ({} as StampConfig['enabled']);
  const has = (k: StampItem) => {
    if (k === 'heartRate') return !!enabled.heartRate && run.averageHeartRate !== undefined;
    if (k === 'place') return !!enabled.place && !!config.placeName;
    return !!enabled[k];
  };
  const value = (k: StampItem): string => {
    switch (k) {
      case 'distance':
        return formatDistanceKm(run.distanceMeters * progressFraction);
      case 'time':
        return formatDuration(run.durationSeconds * progressFraction);
      case 'pace':
        return formatPace(paceSeconds);
      case 'date':
        return formatStampDate(run.date);
      case 'place':
        return config.placeName;
      case 'heartRate':
        return run.averageHeartRate !== undefined
          ? formatHeartRate(run.averageHeartRate, !['bar', 'corner', 'glass', 'rail'].includes(config.layout ?? 'row'))
          : '';
    }
  };

  const finalValue = (item: StampItem) => item === 'distance' ? formatDistanceKm(run.distanceMeters)
    : item === 'time' ? formatDuration(run.durationSeconds)
    : item === 'pace' ? formatPace(Math.max(600, run.averagePaceSecPerKm ?? 0)) : value(item);
  const rawCaption = normalizeCaption(config.caption ?? '');
  const caption = rawCaption.trim() ? rawCaption : '';
  const layout: StampLayout = config.layout ?? 'row';
  const ALL_ITEMS: StampItem[] = ['distance', 'time', 'pace', 'date', 'place', 'heartRate'];
  const activeItems = ALL_ITEMS.filter(has);
  if (activeItems.length === 0 && !caption) return { texts: [], rects: [] };

  // 각인 묶음 크기 배율(§ StampConfig.scale) — 기본 자리(앵커 x/y)는 그대로 두고
  // 글자 크기·내부 간격에만 곱한다. 앵커 자체가 배율을 타면 크기를 키울 때마다
  // 자리가 같이 밀려서 "고정된 자리에서 커진다"는 감각이 깨진다.
  const s = config.scale ?? 1;
  const nodes: StampTextDescriptor[] = [];
  const rects: StampRectDescriptor[] = [];

  // 아래 6개(stack~line)는 디자인 프로젝트 "런 기록 카드 프리셋"의 2a~2f를 그대로
  // 옮긴 것이다(2026-09-02). 목업은 300x533 캔버스라 실제 캔버스(1080x1920)로
  // 옮길 때 M=3.6을 곱한다 — 여백·자리처럼 "고정 길이"는 M만, 글자 크기·내부
  // 간격처럼 "커지고 작아져야 하는 값"은 M*scale(u)을 곱했다. 세로 위치는 시안
  // 그대로(캔버스 맨 위/맨 아래 기준)가 아니라 안전 영역(§7-1) 기준으로 다시
  // 앵커했다 — 시안은 인스타 UI가 뭘 가리는지 고려 안 한 범용 목업이라, 그대로
  // 쓰면 상단/하단 UI에 가려질 수 있어서다. 정확한 폰트 메트릭이 아니라 근사
  // 배수(0.85/0.92/1.05 등)로 줄 간격을 쌓아서, 실기기에서 보고 미세 조정이
  // 필요할 수 있다.
  const M = 3.6;
  const captionStyle = captionMetrics(config);
  const wrappedCaption = caption ? captionLines(caption, config) : [];
  const captionExtra = Math.max(0, wrappedCaption.length - 1) * captionStyle.lineHeight;
  const addCaption = (node: StampTextDescriptor, fromTop = false) => {
    const offset = config.position.x;
    const half = node.anchor === 'middle' ? captionStyle.width / 2 : 0;
    const minX = captionStyle.left + (node.anchor === 'end' ? captionStyle.width : half);
    const maxX = captionStyle.right - (node.anchor === 'start' ? captionStyle.width : half);
    const x = Math.min(maxX, Math.max(minX, node.x - offset)) + offset;
    wrappedCaption.forEach((text, i) => nodes.push({ ...node, key: `caption-${i}`, text, x,
      y: node.y + i * captionStyle.lineHeight - (fromTop ? 0 : captionExtra) }));
  };


  if (layout === 'stack') {
    // 2a "좌하단 스택" — 문구 → 큰 숫자(단위 작게) → 시간·페이스·BPM·날짜 한 줄,
    // 전부 왼쪽 아래 정렬.
    const u = M * s;
    const leftX = 24 * M + config.position.x;
    // 실기기 피드백(2026-09-03): 디자인 원본은 이 블록 아래쪽 여백이 bottom:26px인데
    // 포팅할 때 M을 안 곱한 채(-20, 고정 캔버스 단위) 임시로 넣어 뒀었다 — 2b·2f는
    // 이미 -24*M/-30*M로 제대로 곱해 놨는데 이것만 빠져 있었다. 그만큼 안전 영역
    // 경계에 바짝 붙어 보였던 것 — 디자인 값(26px) 그대로 M을 곱해 맞춘다.
    const bottomAnchor = CANVAS_HEIGHT * (1 - SAFE_AREA_BOTTOM_RATIO) - 26 * M + config.position.y;
    const heroKey = (['distance', 'time', 'pace'] as StampItem[]).find(has);
    const metaItems = activeItems.filter((item) => item !== heroKey);

    const metaFont = 12 * u;
    const heroSize = 58 * u;
    const titleFont = 13 * u;
    const rowGap = 10 * u;

    // 실기기 피드백(2026-09-03): "글씨가 매우 멀리 떨어져 나온다" — 시간·페이스처럼
    // 가운데 줄(hero)이 꺼져 있어도 문구(caption)는 항상 hero 몫의 간격까지 띄운
    // 채였다 — 빈 줄 위에 멀리 떠 보인 원인. 아래에서 위로 실제로 있는 줄끼리만
    // 간격을 두도록 고쳤다(원본 디자인엔 없던, 포팅하며 생긴 버그 — 디자인을
    // 더 받을 필요 없이 배치 계산만 고치면 된다).
    const hasMeta = metaItems.length > 0;
    const hasHero = !!heroKey;
    const metaBaseline = bottomAnchor;
    // hero는 meta가 실제로 있을 때만 그만큼 간격을 두고, meta가 없으면 hero 자신이
    // 맨 아래 줄이 되어 바로 bottomAnchor에 놓인다.
    const heroBaseline = hasMeta ? bottomAnchor - rowGap - heroSize * 0.85 : bottomAnchor;
    // caption은 바로 아래 실제로 있는 줄(hero → meta → 없으면 bottomAnchor 자체)
    // 기준으로만 간격을 둔다 — 없는 줄 몫의 간격은 더하지 않는다.
    //
    // 실기기 피드백(2026-09-03): "글씨가 겹친다" — hero(58*u, 아주 큰 숫자) 위로
    // 문구를 띄우는 간격이 heroSize*0.3(17u 정도)뿐이었다. hero처럼 큰 글자는
    // 실제 글자 몸통이 baseline 위로 그보다 훨씬(0.8~0.9배) 올라오기 때문에,
    // 그 안에 문구가 파고들어 겹쳐 보였다 — 바로 아래(glass 프리셋)에서 이미
    // hero 위쪽 간격에 heroSize*0.92를 쓰고 있는 것과 같은 값으로 맞춘다.
    const captionBaseline = hasHero
      ? heroBaseline - heroSize * 0.92 - rowGap - titleFont * 0.3
      : hasMeta
        ? metaBaseline - rowGap - titleFont * 0.85
        : bottomAnchor - rowGap - titleFont * 0.85;

    if (hasMeta) {
      const metaGap = 14 * u;
      const widths = metaItems.map(item => estimateStampTextWidth(finalValue(item), metaFont));
      const rowWidth = Math.min(CANVAS_WIDTH - 48 * M,
        widths.reduce((a, b) => a + b, 0) + metaGap * (metaItems.length - 1));
      const fitted = fitStampColumns(widths, rowWidth, Math.min(metaGap, 12 * M));
      metaItems.forEach((item, i) => {
        const text = value(item);
        nodes.push({ key: `meta-${i}`, x: leftX + fitted.columns[i].x, y: metaBaseline, size: metaFont * fitted.scale, family: 'JetBrainsMono_500Medium', text, anchor: 'start' });
      });
    }
    if (heroKey) {
      const heroText = value(heroKey);
      nodes.push({ key: 'hero', x: leftX, y: heroBaseline, size: heroSize, family: 'SpaceGrotesk_700Bold', text: heroText, anchor: 'start', parts: splitHeroValue(heroText, heroSize) });
    }
    if (caption) {
      addCaption({ key: 'caption', x: leftX, y: captionBaseline, size: titleFont, family: 'NotoSansKR_500Medium', text: caption, anchor: 'start' });
    }
    return { texts: nodes, rects };
  }

  if (layout === 'bar') {
    // 2b "하단 스탯 바" — 문구+날짜 머리글, 구분선, 그 아래 4칸 통계(거리 칸이
    // 좀 더 넓다).
    const u = M * s;
    const leftX = 20 * M + config.position.x;
    const rightX = CANVAS_WIDTH - 20 * M + config.position.x;
    const bottomAnchor = CANVAS_HEIGHT * (1 - SAFE_AREA_BOTTOM_RATIO) - 24 * M + config.position.y;
    const dateText = has('date') ? value('date') : '';
    const statOrder = (['distance', 'time', 'pace', 'heartRate', 'place'] as StampItem[]).filter(has);

    const headerFont = 15 * u;
    const dateFont = 11 * u;
    const labelFont = 9 * u;
    const dividerGap = 16 * u;
    const rowPadTop = 12 * u;

    // 실기기 피드백(2026-09-03): "글씨가 매우 멀리 떨어져 나온다" — 통계 4칸을 다
    // 꺼도 문구+날짜 머리글은 항상 그 몫의 간격까지 띄운 채였다. 통계가 실제로
    // 있을 때만 그 간격을 반영한다.
    const hasStats = statOrder.length > 0;
    const valueBaseline = bottomAnchor;
    const labelBaseline = valueBaseline - 22 * u * 1.15;
    const dividerY = hasStats ? labelBaseline - labelFont * 0.9 - rowPadTop : bottomAnchor;
    const headerBaseline = dividerY - dividerGap - headerFont * 0.3;

    if (caption) {
      addCaption({ key: 'caption', x: leftX, y: headerBaseline, size: headerFont, family: 'NotoSansKR_700Bold', text: caption, anchor: 'start' });
    }
    if (dateText) {
      nodes.push({ key: 'date', x: rightX, y: headerBaseline, size: dateFont, family: 'JetBrainsMono_500Medium', text: dateText, anchor: 'end', muted: true });
    }
    if (caption || dateText) {
      rects.push({ key: 'divider', x: leftX, y: dividerY, width: rightX - leftX, height: Math.max(1, 1 * u), rx: 0, fill: 'rgba(255,255,255,0.28)' });
    }
    if (statOrder.length > 0) {
      const widths = statOrder.map(item => {
        const finalValue = item === 'distance' ? formatDistanceKm(run.distanceMeters)
          : item === 'time' ? formatDuration(run.durationSeconds)
    : item === 'pace' ? formatPace(Math.max(600, run.averagePaceSecPerKm ?? 0)) : value(item);
        return Math.max(estimateStampTextWidth(STAT_LABEL[item], labelFont),
          estimateStampTextWidth(finalValue, (item === 'distance' ? 22 : 18) * u));
      });
      const fitted = fitStampColumns(widths, rightX - leftX, 12 * M);
      statOrder.forEach((item, index) => {
        const cursorX = leftX + fitted.columns[index].x;
        const isDist = item === 'distance';
        nodes.push({ key: `label-${item}`, x: cursorX, y: labelBaseline, size: labelFont * fitted.scale, family: 'JetBrainsMono_500Medium', text: STAT_LABEL[item], anchor: 'start', muted: true });
        nodes.push({
          key: `value-${item}`,
          x: cursorX,
          y: valueBaseline,
          size: (isDist ? 22 : 18) * u * fitted.scale,
          family: 'SpaceGrotesk_700Bold',
          text: value(item),
          anchor: 'start',
        });
      });
    }
    return { texts: nodes, rects };
  }

  if (layout === 'corner') {
    // 2c "코너 분산" — 위쪽 문구·날짜, 오른쪽에 시간·페이스·평균심박 스택,
    // 왼쪽 아래에 큰 숫자. 네 군데에 정보를 흩어놓는 구성.
    const u = M * s;
    const topLeftX = 24 * M + config.position.x;
    const topRightX = CANVAS_WIDTH - 24 * M + config.position.x;
    const headerFont = 13 * u;
    const headerBaseline = CANVAS_HEIGHT * SAFE_AREA_TOP_RATIO + 24 * M + headerFont * 0.85 + config.position.y;

    if (caption) {
      addCaption({ key: 'caption', x: topLeftX, y: headerBaseline, size: headerFont, family: 'NotoSansKR_700Bold', text: caption, anchor: 'start' }, true);
    }
    // 코너는 켜진 항목에 맞춰 자리를 다시 잡는다(경로 렌더링 FRD §7-5, 2026-10-22).
    // 큰 숫자로 쓴 항목은 통계에서 빼고, 날짜는 통계가 있으면 그 묶음의 첫 줄로,
    // 통계가 없고 큰 숫자가 있으면 큰 숫자 바로 위로 붙인다. 날짜가 혼자 위에 떨어져 보이지 않게 한다.
    const heroKey = (['distance', 'time', 'pace'] as StampItem[]).find(has);
    const statItems = (['time', 'pace', 'heartRate', 'place'] as StampItem[]).filter(k => has(k) && k !== heroKey);
    const dateText = has('date') ? value('date') : '';
    const dateInStack = !!dateText && statItems.length > 0;
    const dateAboveHero = !!dateText && statItems.length === 0 && !!heroKey;
    const heroSize = 66 * u;
    // 실기기 피드백(2026-09-03): 디자인 bottom:26px, M 곱하는 걸 빠뜨렸던 버그(위
    // 'stack' 설명과 동일) — 26*M로 맞춘다.
    const heroBaseline = CANVAS_HEIGHT * (1 - SAFE_AREA_BOTTOM_RATIO) - 26 * M + config.position.y;
    if (dateText) {
      nodes.push(dateAboveHero
        ? { key: 'date', x: 22 * M + config.position.x, y: heroBaseline - heroSize * 0.78 - 8 * u, size: 11 * u, family: 'JetBrainsMono_500Medium', text: dateText, anchor: 'start', muted: true }
        : { key: 'date', x: topRightX, y: headerBaseline, size: 11 * u, family: 'JetBrainsMono_500Medium', text: dateText, anchor: 'end', muted: true });
    }

    if (statItems.length > 0) {
      const labelFont = 9 * u;
      const valueFont = 19 * u;
      const rowGap = 14 * u;
      // 날짜가 있으면 그 바로 아래에서, 없으면 날짜 자리(맨 위)에서 시작한다.
      let cursorY = (dateInStack ? headerBaseline + 12 * u : headerBaseline - headerFont * 0.85) + captionExtra;
      statItems.forEach((item, i) => {
        const labelY = cursorY + labelFont * 0.85;
        const valueY = labelY + valueFont * 1.05;
        const label = item === 'heartRate' ? 'AVG BPM' : STAT_LABEL[item];
        nodes.push({ key: `stat-label-${i}`, x: topRightX, y: labelY, size: labelFont, family: 'JetBrainsMono_500Medium', text: label, anchor: 'end', muted: true });
        nodes.push({ key: `stat-value-${i}`, x: topRightX, y: valueY, size: valueFont, family: 'SpaceGrotesk_700Bold', text: value(item), anchor: 'end' });
        cursorY = valueY + rowGap;
      });
    }

    if (heroKey) {
      const heroText = value(heroKey);
      nodes.push({
        key: 'hero',
        x: 22 * M + config.position.x,
        y: heroBaseline,
        size: heroSize,
        family: 'SpaceGrotesk_700Bold',
        text: heroText,
        anchor: 'start',
        parts: splitHeroValue(heroText, heroSize),
      });
    }
    return { texts: nodes, rects };
  }

  if (layout === 'glass') {
    // 2d "글래스 플레이트" — 반투명 유리판 카드. SVG엔 backdrop-filter blur가
    // 없어 반투명 채우기 + 옅은 테두리로 근사한다.
    const u = M * s;
    const heroKey = (['distance', 'time', 'pace'] as StampItem[]).find(has);
    const statItems = activeItems.filter((item) => item !== heroKey && item !== 'date');
    const dateText = has('date') ? value('date') : '';
    const hasHeader = !!caption || !!dateText;

    const panelWidth = CANVAS_WIDTH - 32 * M;
    const padX = Math.min(20 * u, panelWidth * 0.15);
    const padY = 20 * u;
    const gap = 14 * u;
    const headerFont = 13 * u;
    const heroSize = 46 * u;
    const labelFont = 9 * u;
    const valueFont = 16 * u;
    const colGap = 20 * u; // 통계 칸 사이 최소 간격(겹침 방지)

    const headerLineH = hasHeader ? headerFont * 1.3 + captionExtra : 0;
    const heroLineH = heroKey ? heroSize * 1.05 : 0;
    const statLineH = statItems.length > 0 ? labelFont * 1.3 + valueFont * 1.15 : 0;
    let inner = headerLineH;
    if (heroKey) inner += (hasHeader ? gap : 0) + heroLineH;
    if (statItems.length > 0) inner += (heroKey ? gap : hasHeader ? gap : 0) + statLineH;
    const panelHeight = inner + padY * 2;

    // 카드가 화면 밖으로 커지지 않도록 내부 통계만 가용 폭에 맞춘다.
    const contentWidth = panelWidth - padX * 2;
    const statWidths = statItems.map(item => Math.max(
      estimateStampTextWidth(STAT_LABEL[item], labelFont),
      estimateStampTextWidth(finalValue(item), valueFont)));
    const rowWidth = Math.min(contentWidth,
      statWidths.reduce((a, b) => a + b, 0) + colGap * Math.max(0, statItems.length - 1));
    const fitted = fitStampColumns(statWidths, rowWidth, Math.min(colGap, 12 * M));

    const panelLeft = 16 * M + config.position.x;
    const panelRight = panelLeft + panelWidth;
    // 실기기 피드백(2026-09-03): 디자인 bottom:18px, M 곱하는 걸 빠뜨렸던 버그(위
    // 'stack' 설명과 동일) — 18*M로 맞춘다.
    const panelBottom = CANVAS_HEIGHT * (1 - SAFE_AREA_BOTTOM_RATIO) - 18 * M + config.position.y;
    const panelTop = panelBottom - panelHeight;

    rects.push({
      key: 'glass-bg',
      x: panelLeft,
      y: panelTop,
      width: panelWidth,
      height: panelHeight,
      rx: 18 * u,
      stroke: 'rgba(255,255,255,0.14)',
    });

    let cursor = panelTop + padY;
    if (hasHeader) {
      cursor += headerFont * 0.85;
      if (caption) {
        addCaption({ key: 'caption', x: panelLeft + padX, y: cursor, size: headerFont, family: 'NotoSansKR_700Bold', text: caption, anchor: 'start' }, true);
      }
      if (dateText) {
        nodes.push({ key: 'date', x: panelRight - padX, y: cursor, size: 11 * u, family: 'JetBrainsMono_500Medium', text: dateText, anchor: 'end', muted: true });
      }
    }
    cursor += captionExtra;
    if (heroKey) {
      cursor += (hasHeader ? gap : 0) + heroSize * 0.92;
      const heroText = value(heroKey);
      nodes.push({
        key: 'hero',
        x: panelLeft + padX,
        y: cursor,
        size: heroSize,
        family: 'SpaceGrotesk_700Bold',
        text: heroText,
        anchor: 'start',
        parts: splitHeroValue(heroText, heroSize),
      });
    }
    if (statItems.length > 0) {
      cursor += (heroKey ? gap : hasHeader ? gap : 0) + labelFont * 0.85;
      const valueY = cursor + valueFont * 1.05;
      statItems.forEach((item, i) => {
        const colX = panelLeft + padX + fitted.columns[i].x;
        nodes.push({ key: `stat-label-${item}`, x: colX, y: cursor, size: labelFont * fitted.scale, family: 'JetBrainsMono_500Medium', text: STAT_LABEL[item], anchor: 'start', muted: true });
        nodes.push({ key: `stat-value-${item}`, x: colX, y: valueY, size: valueFont * fitted.scale, family: 'SpaceGrotesk_700Bold', text: value(item), anchor: 'start' });
      });
    }
    return { texts: nodes, rects };
  }

  if (layout === 'rail') {
    // 2e "사이드 레일" — 왼쪽 끝에 세로 네온 선, 그 옆에 거리·시간·페이스·평균심박·
    // 날짜를 위아래로 쌓는다(거리만 크게).
    //
    // 실기기 피드백(2026-09-03): "글씨를 더 키워도 될 것 같다, 황금비율 같은 거
    // 없나" — label(9*u)은 bar·corner·glass 세 프리셋과 공유하는 "작은 태그"
    // 크기라 통일성 때문에 그대로 두고, 값 크기만 황금비(φ≈1.618)로 다시 짰다:
    // otherValueFont를 20→22로 살짝 키우고, distValueFont(거리, 제일 강조할
    // 숫자)는 otherValueFont*φ로 계산 — 이전엔 34/20=1.7배로 임의 비율이었다.
    const PHI = 1.618;
    const u = M * s;
    const railPadLeft = 22 * M;
    const labelFont = 9 * u;
    const otherValueFont = 22 * u;
    const distValueFont = otherValueFont * PHI;
    const rowGap = 20 * u;
    const railX = config.position.x;
    const captionFont = 13 * u;

    const rows: { label: string; text: string; big?: boolean }[] = [];
    if (has('distance')) rows.push({ label: 'DISTANCE', text: value('distance'), big: true });
    if (has('time')) rows.push({ label: 'TIME', text: value('time') });
    if (has('pace')) rows.push({ label: 'PACE', text: value('pace') });
    if (has('heartRate')) rows.push({ label: 'AVG BPM', text: value('heartRate') });
    if (has('date')) rows.push({ label: 'DATE', text: value('date') });
    if (has('place')) rows.push({ label: 'PLACE', text: value('place') });

    const hasRail = rows.length > 0;
    // 실기기 피드백: "위치도 저기가 최선인가?" — 기존엔 스택(rows)만 캔버스
    // 세로 중앙에 놓고 문구는 그 아래 덧붙이는 식이라, 스택+문구를 합친
    // 블록의 실제 중심이 안전 영역 중심보다 아래로 처졌다. 문구 몫까지 미리
    // 계산해 블록 전체를 안전 영역(§7-1) 안에서 가운데 두도록 고쳤다 — 항목이
    // 많아 블록이 안전 영역보다 커지는 경우엔 위쪽 경계에서 시작(잘리는 것보다
    // 나음).
    const rowHeights = rows.map((r) => labelFont * 1.2 + (r.big ? distValueFont : otherValueFont) * 1.05);
    const totalHeight = rowHeights.reduce((a, b) => a + b, 0) + rowGap * Math.max(0, rows.length - 1);
    const captionBlockHeight = caption && hasRail ? rowGap + captionFont * 1.15 + captionExtra : 0;
    const combinedHeight = totalHeight + captionBlockHeight;
    const safeTop = CANVAS_HEIGHT * SAFE_AREA_TOP_RATIO;
    const safeBottom = CANVAS_HEIGHT * (1 - SAFE_AREA_BOTTOM_RATIO);
    const blockTop = safeTop + Math.max(0, (safeBottom - safeTop - combinedHeight) / 2);
    let railTop = blockTop + config.position.y;
    let railBottom = railTop;

    if (hasRail) {
      railBottom = railTop + totalHeight;
      rects.push({ key: 'rail-line', x: railX, y: railTop, width: 3 * u, height: totalHeight, rx: 0, fill: GLOW });

      let cursorY = railTop;
      rows.forEach((r, i) => {
        const valueFont = r.big ? distValueFont : otherValueFont;
        const labelY = cursorY + labelFont * 0.85;
        const valueY = labelY + valueFont * 0.95;
        nodes.push({ key: `rail-label-${i}`, x: railX + railPadLeft, y: labelY, size: labelFont, family: 'JetBrainsMono_500Medium', text: r.label, anchor: 'start', muted: true });
        nodes.push({ key: `rail-value-${i}`, x: railX + railPadLeft, y: valueY, size: valueFont, family: 'SpaceGrotesk_700Bold', text: r.text, anchor: 'start' });
        cursorY += rowHeights[i] + rowGap;
      });
    }
    if (caption) {
      addCaption({
        key: 'caption',
        x: hasRail ? railX + railPadLeft : CANVAS_WIDTH - 22 * M + config.position.x,
        y: hasRail
          ? railBottom + rowGap + captionFont * 0.8
          : CANVAS_HEIGHT * (1 - SAFE_AREA_BOTTOM_RATIO) - 24 * M + config.position.y,
        size: captionFont,
        family: 'NotoSansKR_700Bold',
        text: caption,
        anchor: hasRail ? 'start' : 'end',
      }, hasRail);
    }
    return { texts: nodes, rects };
  }

  if (layout === 'line') {
    // 2f "원 라인" — 문구(크게) 아래 짧은 구분선, 그 아래 통계를 한 줄 문자열로
    // 이어붙인다. 전부 가운데 정렬.
    const u = M * s;
    const centerX = CANVAS_WIDTH / 2 + config.position.x;
    const bottomAnchor = CANVAS_HEIGHT * (1 - SAFE_AREA_BOTTOM_RATIO) - 30 * M + config.position.y;
    const gap = 12 * u;
    // 2026-09-16 실기기 피드백 — 문구가 너무 크게 나온다. 26→22로 줄이고
    // 아래 titleBaseline도 함께 내렸다. 정확한 값은 실기기에서 다시 볼 것.
    const titleFont = 22 * u;
    const dividerW = 28 * u;

    // 시안의 oneLine 템플릿("{{d}} KM · {{t}} · {{pc}}/KM · {{b}} BPM · {{dt}}")을
    // 근사 — 정확한 대소문자·구분자 재조합 대신 이미 포맷된 값을 그대로 이어붙인다.
    const lineItems = (['distance', 'time', 'pace', 'heartRate', 'date', 'place'] as StampItem[]).filter(has);
    const lineText = (getValue: (item: StampItem) => string) => lineItems.map(item => {
      const text = getValue(item);
      return ['distance', 'pace', 'heartRate'].includes(item) ? text.toUpperCase() : text;
    }).join(' · ');
    const oneLine = lineText(value);
    // 기본 너비는 완성 값으로 고정하고, 사용자 크기 배율은 그 위에 적용한다.
    const fitted = fitStampColumns([(config.font && config.font !== 'preset' ? estimateStampTextWidth : estimateOneLineTextWidth)(lineText(finalValue), 11 * M)], CANVAS_WIDTH - 24 * M, 0);
    const oneLineFont = 11 * u * fitted.scale;

    // 실기기 피드백(2026-09-03): "글씨가 매우 멀리 떨어져 나온다" — 통계를 다 꺼서
    // 한 줄(oneLine)이 비어도 문구(caption)는 항상 그 몫의 간격까지 띄운 채였다.
    // oneLine이 실제로 있을 때만 그 간격을 반영한다.
    const hasOneLine = !!oneLine;
    const oneLineBaseline = bottomAnchor;
    const dividerY = oneLineBaseline - oneLineFont * 1.3 - gap;
    const titleBaseline = hasOneLine ? dividerY - gap - titleFont * 0.7 : bottomAnchor - titleFont * 0.75;

    if (oneLine) {
      nodes.push({ key: 'oneLine', x: centerX, y: oneLineBaseline, size: oneLineFont, family: 'JetBrainsMono_500Medium', text: oneLine, anchor: 'middle' });
      rects.push({ key: 'divider', x: centerX - dividerW / 2, y: dividerY, width: dividerW, height: Math.max(1, 2 * u), rx: 0, fill: 'rgba(255,255,255,0.5)' });
    }
    if (caption) {
      addCaption({ key: 'caption', x: centerX, y: titleBaseline, size: titleFont, family: 'NotoSansKR_700Bold', text: caption, anchor: 'middle' });
    }
    return { texts: nodes, rects };
  }

  // 'row' — 가운데 한 줄 + 문구는 그 위에.
  const centerX = CANVAS_WIDTH / 2 + config.position.x;
  const baseY = STAMP_DEFAULT_Y + config.position.y;
  const items = activeItems.map(value);

  if (caption) {
    addCaption({
      key: 'caption',
      x: centerX,
      y: baseY - 58 * s,
      size: 34 * s,
      family: 'NotoSansKR_500Medium',
      text: caption,
      anchor: 'middle',
    });
  }
  if (items.length > 0) {
    const fontSize = 28 * s;
    const gap = 22 * s;
    const widths = activeItems.map(item => estimateStampTextWidth(finalValue(item), fontSize));
    const totalWidth = Math.min(CANVAS_WIDTH - 48 * M,
      widths.reduce((a, b) => a + b, 0) + gap * (items.length - 1));
    const fitted = fitStampColumns(widths, totalWidth, Math.min(gap, 12 * M));
    items.forEach((text, i) => {
      nodes.push({
        key: `item-${i}`,
        x: centerX - totalWidth / 2 + fitted.columns[i].x,
        y: baseY,
        size: fontSize * fitted.scale,
        family: 'JetBrainsMono_700Bold',
        text,
        anchor: 'start',
      });
    });
  }

  return { texts: nodes, rects };
}

function stampTextContent(node: StampTextDescriptor) {
  return node.parts
    ? node.parts.map((part, index) => <TSpan key={index} fontSize={part.size}>{part.text}</TSpan>)
    : node.text;
}

export function StampLayerSvg({
  run,
  config,
  progressFraction,
}: {
  run: RunRecord;
  config: StampConfig;
  progressFraction: number;
}) {
  const { texts, rects } = stampLayoutDescriptors(run, config, progressFraction);
  if (texts.length === 0 && rects.length === 0) return null;

  // row/hero는 밝은 글씨만으로는 밝은 배경 사진 위에서 흐려 보인다는 실기기
  // 피드백(2026-09)으로 어두운 아웃라인(두꺼운 stroke) + 별도 블러 사본을 겹치는
  // 강한 처리를 쓴다. 반면 나머지 6개(디자인 2a~2f를 그대로 옮긴 것)는 원본이
  // 옅은 text-shadow 하나뿐인데 그 강한 처리를 그대로 씌웠더니 "안쪽만 빛나고
  // 겉은 새까맣다"는 피드백(2026-09-02) — 원본만큼 옅은, 흐릿한 그림자 하나만
  // 깔고 굵은 외곽선 없이 또렷한 글씨를 올리는 쪽으로 나눴다.
  const softShadow = !['row', 'hero'].includes(config.layout ?? 'row');

  return (
    <>
      {/* 도형(카드 배경·구분선)이 글씨보다 먼저 — 뒤에 깔린다. */}
      {rects.map((r) => (
        <SvgRect
          key={r.key}
          x={r.x}
          y={r.y}
          width={r.width}
          height={r.height}
          rx={r.rx}
          fill={r.fill ?? 'rgba(10,12,15,0.72)'}
          stroke={r.stroke}
          strokeWidth={r.stroke ? 1 : undefined}
        />
      ))}
      <StampTextsSvg texts={texts.filter(n => !n.softShadow)} softShadow={softShadow} />
      <StampTextsSvg texts={texts.filter(n => n.softShadow)} softShadow />
    </>
  );
}

// 러닝 데이터의 라벨(TIME·PACE·날짜 등, muted)은 값보다 옅게 둔다. 그 위계가 디자인이다.
// 예전 투명도 .5는 밝은 배경에서 사진 색과 섞여 라벨이 사라졌다(QA 2026-09-29).
// 위계가 남는 선까지만 올린다. RouteRendererModule.swift의 stampMutedAlpha·
// stampMutedShadowAlpha와 같은 값이어야 편집 화면과 저장한 영상이 같게 보인다.
// 값은 실기기에서 보며 정한다(stamp-label-legibility 구현 노트).
export const STAMP_MUTED_ALPHA = 0.9;
export const STAMP_MUTED_SHADOW_ALPHA = 0.9;

function StampTextsSvg({ texts, softShadow, applyShadow = true }: { texts: StampTextDescriptor[]; softShadow: boolean; applyShadow?: boolean }) {
  return <>
      {/* 정적 썸네일은 필터를 묶고, 실시간 미리보기는 네이티브 그림자로 처리한다. */}
      {!softShadow && texts.map((n) => (
        <SvgText key={n.key} x={n.x} y={n.y} textAnchor={n.anchor} fontSize={n.size}
          fontFamily={n.family} fill="none" stroke={n.contrastColor === '#FFFFFF' ? 'rgba(255,255,255,0.85)' : 'rgba(11,13,16,0.85)'} strokeWidth={n.size * 0.24}>
          {stampTextContent(n)}
        </SvgText>
      ))}
      <G filter={applyShadow ? "url(#stampGlow)" : undefined}>
        {texts.map((n) => (
          <SvgText key={n.key} x={n.x} y={n.y} textAnchor={n.anchor} fontSize={n.size}
            fontFamily={n.family} fill={softShadow && applyShadow ? n.contrastColor : n.color} fillOpacity={softShadow && applyShadow ? (n.muted ? STAMP_MUTED_SHADOW_ALPHA : .55) : n.muted ? STAMP_MUTED_ALPHA : 1}>
            {stampTextContent(n)}
          </SvgText>
        ))}
      </G>
      {softShadow && applyShadow && texts.map((n) => (
        <SvgText key={n.key} x={n.x} y={n.y} textAnchor={n.anchor} fontSize={n.size}
          fontFamily={n.family} fill={n.color} fillOpacity={n.muted ? STAMP_MUTED_ALPHA : 1}>
          {stampTextContent(n)}
        </SvgText>
      ))}
  </>;
}

// 카운트업 도중 뷰 크기가 흔들리지 않도록 완성 값으로 고정한다.
function stampTextViewport(node: StampTextDescriptor): CanvasRect {
  // 폰트 실측 차이와 굵은 외곽선에도 여유를 둬 글자와 그림자가 잘리지 않게 한다.
  const width = node.parts
    ? node.parts.reduce((sum, part) => sum + Array.from(part.text).length * part.size * 1.2, 0)
    : Array.from(node.text).length * node.size * 1.2;
  const left = node.anchor === 'end' ? node.x - width : node.anchor === 'middle' ? node.x - width / 2 : node.x;
  const padding = Math.max(32, node.size * .24);
  return { x: left - padding, y: node.y - node.size * 1.4 - padding,
    width: Math.max(1, width + padding * 2), height: node.size * 1.9 + padding * 2 };
}

function sameStampText(a: StampTextDescriptor, b: StampTextDescriptor) {
  return a.key === b.key && a.x === b.x && a.y === b.y && a.size === b.size && a.family === b.family
    && a.text === b.text && a.anchor === b.anchor && a.muted === b.muted && a.softShadow === b.softShadow
    && a.color === b.color && a.contrastColor === b.contrastColor
    && a.parts?.length === b.parts?.length
    && (a.parts?.every((part, i) => part.text === b.parts?.[i].text && part.size === b.parts?.[i].size) ?? true);
}

type StampPreviewFit = { fitScale: number; offsetX: number; offsetY: number; viewWidth: number; viewHeight: number };

type PreviewTextProps = { node: StampTextDescriptor; viewport: CanvasRect; softShadow: boolean }
  & Pick<StampPreviewFit, 'fitScale' | 'offsetX' | 'offsetY'>;

const StampPreviewText = memo(function StampPreviewText({ node, viewport, softShadow, fitScale, offsetX, offsetY }: PreviewTextProps) {
  // 실시간 숫자는 SVG의 CPU 필터 대신 iOS 합성 레이어의 그림자를 사용한다.
  // 글자·단위·폰트·좌표는 정적 SVG와 같은 기술자를 그대로 사용한다.
  return <View style={{ position: 'absolute', left: offsetX + viewport.x * fitScale,
    top: offsetY + viewport.y * fitScale, width: viewport.width * fitScale, height: viewport.height * fitScale,
    shadowColor: softShadow ? node.contrastColor : node.color, shadowOpacity: softShadow ? (node.muted ? STAMP_MUTED_SHADOW_ALPHA : .55) : 1,
    shadowRadius: 6 * fitScale, shadowOffset: { width: 0, height: 0 } }}>
    <Svg width={viewport.width * fitScale} height={viewport.height * fitScale}
      viewBox={`${viewport.x} ${viewport.y} ${viewport.width} ${viewport.height}`} preserveAspectRatio="none">
      <StampTextsSvg texts={[node]} softShadow={softShadow} applyShadow={false} />
    </Svg>
  </View>;
}, (a, b) => a.viewport === b.viewport && a.softShadow === b.softShadow && a.fitScale === b.fitScale
  && a.offsetX === b.offsetX && a.offsetY === b.offsetY && sameStampText(a.node, b.node));

const StampPreviewShapes = memo(function StampPreviewShapes({ rects, fitScale, offsetX, offsetY, viewWidth, viewHeight }:
  { rects: StampRectDescriptor[] } & StampPreviewFit) {
  if (!rects.length) return null;
  return <Svg width={viewWidth} height={viewHeight} style={{ position: 'absolute' }}>
    <G transform={`translate(${offsetX} ${offsetY}) scale(${fitScale})`}>
      {rects.map(rect => <SvgRect key={rect.key} x={rect.x} y={rect.y} width={rect.width} height={rect.height}
        rx={rect.rx} fill={rect.fill ?? 'rgba(10,12,15,0.72)'} stroke={rect.stroke} strokeWidth={rect.stroke ? 1 : undefined} />)}
    </G>
  </Svg>;
});

function StampPreviewLayer({ run, config, progressFraction, paceTimeline = [], options = {}, ...fit }:
  { run: RunRecord; config: StampConfig; progressFraction: number; paceTimeline?: number[]; options?: StampDescriptorOptions }
  & StampPreviewFit) {
  const optionsKey = JSON.stringify(options);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const finalLayout = useMemo(() => stampLayoutDescriptors(run, config, 1, undefined, options), [run, config, optionsKey]);
  const viewports = useMemo(() => new Map(finalLayout.texts.map(node => {
    const viewport = stampTextViewport(node);
    // 구간 페이스가 평균보다 자릿수가 길어져도 그림자/글자가 잘리지 않게 한다.
    return [node.key, { ...viewport, x: viewport.x - node.size, width: viewport.width + node.size * 2 }];
  })), [finalLayout]);
  const { texts, rects } = stampLayoutDescriptors(run, config, progressFraction,
    paceAtProgress(paceTimeline, progressFraction, run.averagePaceSecPerKm), options);
  if (!texts.length && !rects.length) return null;
  const softShadow = !['row', 'hero'].includes(config.layout ?? 'row');
  return <>
    <StampPreviewShapes rects={finalLayout.rects} {...fit} />
    {texts.map(node => <StampPreviewText key={node.key} node={node} viewport={viewports.get(node.key)!}
      softShadow={node.softShadow ?? softShadow} fitScale={fit.fitScale} offsetX={fit.offsetX} offsetY={fit.offsetY} />)}
  </>;
}

export type CanvasRect = { x: number; y: number; width: number; height: number };

// 경로의 (사용자 transform을 적용하기 전) 캔버스 좌표 바운즈 — 각인의
// computeStampBounds와 같은 목적(선택 박스)의 경로 그림 버전.
export type CanvasCenterRect = { cx: number; cy: number; width: number; height: number };

// 2026-09-16 결정 — "편집의 경로 그림 영역도 터치 영역을 점선으로 표기한다.
// 각인처럼." 일부러 여기서 transform(위치·회전·스케일)을 적용하지 않는다 —
// 두 가지 실기기 피드백(2026-09-17) 때문에 적용하는 쪽을 렌더링 쪽으로 옮겼다.
//
// 1. **회전하면 박스가 같이 안 돌고 제자리에서 커지기만 했다**: 축 정렬(min/max)
//    envelope으로 접으면 회전할수록 원본보다 큰 사각형이 나온다.
// 2. **이동·회전·크기 조절 중엔 박스가 안 움직이다가 손을 뗀 뒤에야 따라왔다**:
//    실제 경로는 Reanimated SharedValue(tx/ty/tScale/tRotation)를 UI 스레드에서
//    직접 읽어 리렌더 없이 매 프레임 움직이는데(끊김을 없애려고 이렇게 설계됨 —
//    groupTransform 설명 참고), 이 함수는 커밋된 transform(React state)만 봐서
//    그 프레임들을 놓쳤다.
//
// 여기서는 변형 전 영역만 반환한다. 선택 박스와 경로를 같은 Skia Group에
// 넣어 별도 좌표 변환이나 SVG 속성 갱신 없이 같은 변형을 상속하게 한다.
export function computeRouteLocalBounds(points: Point[]): CanvasCenterRect | null {
  const projected = projectPoints(points);
  if (projected.length === 0) return null;
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  for (const p of projected) {
    left = Math.min(left, p.x);
    right = Math.max(right, p.x);
    top = Math.min(top, p.y);
    bottom = Math.max(bottom, p.y);
  }
  // 선 두께·글로우 반경만큼 여유를 둔다 — 각인의 28px 패딩과 같은 성격.
  const padding = 40;
  return {
    cx: (left + right) / 2,
    cy: (top + bottom) / 2,
    width: right - left + padding * 2,
    height: bottom - top + padding * 2,
  };
}

// 실기기 피드백(2026-09-02): 각인도 드로잉처럼 화면에서 직접 탭해 고르고
// 끌기·핀치로 위치·크기를 바꿀 수 있게 해달라는 요청 — edit.tsx가 탭 지점이
// 각인 위인지 판정(히트테스트)하고, 선택 중엔 이 사각형으로 점선 박스를 그린다.
// 진행률에 따라 숫자가 카운트업되며 폭이 미세하게 변하지만(예: "0.00km"→"5.23km")
// 자리·대략적인 크기는 거의 안 변하므로, 히트테스트·선택 박스 목적으로는 완주
// 시점(progressFraction=1) 값으로 고정 계산해도 충분하다 — 매 프레임 재계산할
// 필요가 없다.
// texts·rects 각각의 (패딩 없는) 캔버스 좌표 박스 — computeStampBounds(전체
// envelope 하나)와 computeStampHitRects(항목별로 나눠 반환) 둘이 공유한다.
function stampNodeBoxes(
  texts: StampTextDescriptor[],
  rects: StampRectDescriptor[],
  forThumbnail: boolean
): CanvasRect[] {
  // 썸네일은 한글 문구·폭이 넓은 영문도 잘리지 않도록 보수적으로 추정한다.
  const textWidth = (text: string, size: number, family: string) => forThumbnail
    ? Array.from(text).reduce((sum, char) => sum + size * (char.charCodeAt(0) > 127 || /[MW@%]/.test(char) ? 1.1 : 0.7), 0)
    : (family.startsWith('Pretendard_') || family.startsWith('NotoSansKR_') ? estimateStampTextWidth : estimateOneLineTextWidth)(text, size);
  const boxes: CanvasRect[] = texts.map((n) => {
    const width = n.key.startsWith('caption-')
      ? Math.max(textWidth(n.text, n.size, n.family), estimateStampTextWidth(n.text, n.size))
      : n.parts
      ? n.parts.reduce((sum, p) => sum + textWidth(p.text, p.size, n.family), 0)
      : textWidth(n.text, n.size, n.family);
    const left = n.anchor === 'middle' ? n.x - width / 2 : n.anchor === 'end' ? n.x - width : n.x;
    const top = n.y - n.size * (forThumbnail ? 1.2 : 0.85);
    return { x: left, y: top, width, height: n.size * 1.15 }; // *1.15 ≈ 0.85(위) + 0.3(대략적인 descent)
  });
  // 카드 배경처럼 텍스트보다 더 넓게 퍼진 도형도 각자의 박스로 더한다 — 카드
  // 프리셋은 이 rects만으로도 사실상 정확한 바운즈가 나온다.
  for (const r of rects) boxes.push({ x: r.x, y: r.y, width: r.width, height: r.height });
  return boxes;
}

function envelopeOf(boxes: CanvasRect[]): { left: number; right: number; top: number; bottom: number } {
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  for (const b of boxes) {
    left = Math.min(left, b.x);
    right = Math.max(right, b.x + b.width);
    top = Math.min(top, b.y);
    bottom = Math.max(bottom, b.y + b.height);
  }
  return { left, right, top, bottom };
}

// 실기기 피드백(2026-09-02): 각인도 드로잉처럼 화면에서 직접 탭해 고르고
// 끌기·핀치로 위치·크기를 바꿀 수 있게 해달라는 요청 — edit.tsx가 탭 지점이
// 각인 위인지 판정(히트테스트)하고, 선택 중엔 이 사각형으로 점선 박스를 그린다.
// 진행률에 따라 숫자가 카운트업되며 폭이 미세하게 변하지만(예: "0.00km"→"5.23km")
// 자리·대략적인 크기는 거의 안 변하므로, 히트테스트·선택 박스 목적으로는 완주
// 시점(progressFraction=1) 값으로 고정 계산해도 충분하다 — 매 프레임 재계산할
// 필요가 없다.
//
// forThumbnail(true)일 때는 여전히 "전부를 담는 envelope 하나"를 반환한다 —
// 썸네일 크롭 창을 정할 땐 흩어진 항목 중 어느 하나도 잘리면 안 되므로 여러
// 조각으로 나누면 오히려 안 맞는다.
export function computeStampBounds(run: RunRecord, config: StampConfig, forThumbnail = false): CanvasRect | null {
  const { texts, rects } = stampLayoutDescriptors(run, config, 1);
  if (texts.length === 0 && rects.length === 0) return null;
  const { left, right, top, bottom } = envelopeOf(stampNodeBoxes(texts, rects, forThumbnail));
  const padding = 28;
  return {
    x: left - padding,
    y: top - padding,
    width: right - left + padding * 2,
    height: bottom - top + padding * 2,
  };
}

// 항목 간 거리가 가까워도 합치지 않는다. 연쇄 병합은 코너의 거리와 오른쪽
// 통계, 스탯바의 구분선 사이 빈 공간까지 큰 선택 사각형으로 만들었다.
export function computeStampHitRects(run: RunRecord, config: StampConfig, zeroOffsets = false): CanvasRect[] {
  // 문구는 따로 잡는다(computeCaptionHitRect).
  const { texts, rects } = stampLayoutDescriptors(run, config, 1, undefined, { part: 'items', zeroOffsets });
  const groups = new Map<string, CanvasRect[]>();
  texts.forEach((text) => {
    // 같은 항목의 이름과 값만 묶고 강조값·날짜·문구는 독립적으로 둔다.
    const key = text.key.startsWith('caption-') ? 'caption'
      : text.key.replace(/^(?:(stat|rail|volt)-)?(?:label|value)-/, (_, prefix) => `${prefix ?? 'stat'}-field-`);
    const boxes = groups.get(key) ?? [];
    boxes.push(...stampNodeBoxes([text], [], false));
    groups.set(key, boxes);
  });
  const regions = Array.from(groups.values(), (boxes) => {
    const { left, right, top, bottom } = envelopeOf(boxes);
    return { x: left, y: top, width: right - left, height: bottom - top };
  });
  // 실제 카드 배경은 전체가 선택 대상이다. 장식 선은 자체 영역만 가진다.
  const card = rects.find(rect => rect.key === 'glass-bg');
  const outsideCard = card ? regions.filter(region =>
    region.x < card.x || region.y < card.y ||
    region.x + region.width > card.x + card.width ||
    region.y + region.height > card.y + card.height) : regions;
  const padding = 16;
  return [...outsideCard, ...stampNodeBoxes([], rects, false)].map(region => ({
    x: region.x - padding,
    y: region.y - padding,
    width: region.width + padding * 2,
    height: region.height + padding * 2,
  }));
}

/** 문구마다 감싸는 탭 영역. 나중에 넣은(위에 그려진) 문구가 뒤에 온다. 옛 저장분은 id가 'legacy'다. */
export function computeCaptionHitRects(run: RunRecord, config: StampConfig, options: StampDescriptorOptions = {}): { id: string; rect: CanvasRect }[] {
  const { texts } = stampLayoutDescriptors(run, config, 1, undefined, { ...options, part: 'caption' });
  const groups = new Map<string, StampTextDescriptor[]>();
  for (const node of texts) {
    // caption-<id>-<줄>. 옛 저장분은 caption-<줄>이라 하나로 묶는다.
    const match = node.key.match(/^caption-(.+)-\d+$/);
    const id = isFreeCaption(config) && match ? match[1] : 'legacy';
    groups.set(id, [...(groups.get(id) ?? []), node]);
  }
  const padding = 16;
  return Array.from(groups, ([id, nodes]) => {
    const { left, right, top, bottom } = envelopeOf(stampNodeBoxes(nodes, [], false));
    return { id, rect: { x: left - padding, y: top - padding, width: right - left + padding * 2, height: bottom - top + padding * 2 } };
  });
}

// route-thumbnail.tsx가 예전 이름으로 import 하던 것과의 호환.
export { StampLayerSvg as StampLayer };
