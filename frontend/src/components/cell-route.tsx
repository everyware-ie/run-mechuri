import { useIsFocused } from 'expo-router';
import { memo, useEffect, useMemo, useState } from 'react';
import { AppState, View } from 'react-native';
import { useReducedMotion, useSharedValue } from 'react-native-reanimated';

import { cellRoute, type CellPreset, type DrawingPoint } from '@/lib/drawing';
import { resolveRouteStyle } from '@/lib/editor-style';
import { CANVAS_WIDTH, cumulativeCanvasDistances } from '@/lib/route-projection';
import { lightingDistanceMeters } from '@/lib/segment-lighting';
import { CYCLE_SECONDS, RouteDrawingCanvas, skPath } from './route-preview';

// FRD: docs/specs/frd/group-drawing.md §5 경로 프리셋, §4 모인 화면 (움직임)
// 편집 화면의 프리셋을 그대로 쓴다. 칸 너비를 편집 화면의 1080으로 보고 선, 빛, 입자를 같은 비율로 줄인다.

/** 선 색과 두께는 고르지 않고 프리셋의 처음 값을 쓴다. */
const LINE = resolveRouteStyle();
const ignore = () => {};
/** 한 번 그리고 멈춘다. 끝에 닿으면 시계가 처음으로 돌아가므로 조금 일찍 멈춘다. */
const ONCE_MS = CYCLE_SECONDS * 1000 - 400;

type Props = {
  points: DrawingPoint[];
  distanceMeters: number;
  preset: CellPreset;
  width: number;
  height: number;
  /** 칸 높이에 대한 경로의 크기 */
  routeScale: number;
  /** 0이면 다 그려진 모습이다. 값이 커질 때마다 처음부터 한 번 그리고 멈춘다. null이면 그릴 차례를 기다리며 비워 둔다. */
  play?: number | null;
  /** 저장 화면의 영상 미리보기. 멈추지 않고 되풀이한다 */
  loop?: boolean;
  /** 화면 1dp에 해당하는 1080 캔버스의 길이를 바꾼다. 칸이 아니라 작은 그림에 쓸 때 준다. */
  unit?: number;
};

export const CellRoute = memo(function CellRoute({ points, distanceMeters, preset, width, height, routeScale, play: turn = 0, loop, unit = width / CANVAS_WIDTH }: Props) {
  const still = useReducedMotion();
  const play = turn ?? 0;
  const focused = useIsFocused();
  const [active, setActive] = useState(() => AppState.currentState === 'active');
  const [playing, setPlaying] = useState(play > 0);
  const [seen, setSeen] = useState(play);
  if (seen !== play) {
    setSeen(play);
    setPlaying(play > 0);
  }
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (s) => setActive(s === 'active'));
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    if (!playing || loop) return;
    const timer = setTimeout(() => setPlaying(false), ONCE_MS);
    return () => clearTimeout(timer);
  }, [playing, play, loop]);

  const route = useMemo(() => {
    const projected = cellRoute(points, width / unit, height / unit, routeScale);
    const cumulative = cumulativeCanvasDistances(projected);
    return { projected, cumulative, total: cumulative[cumulative.length - 1] ?? 0, path: skPath(projected) };
  }, [points, width, height, unit, routeScale]);
  const meters = useMemo(() => lightingDistanceMeters(distanceMeters, points), [distanceMeters, points]);
  const transform = useMemo(() => [{ scale: unit }], [unit]);
  const one = useSharedValue(1), zero = useSharedValue(0);
  // 동작 줄이기를 켰으면 기다리지 않고 완성된 모습을 보인다
  if (points.length < 2 || (turn === null && !still)) return null;
  return (
    <View pointerEvents="none" style={{ width, height }}>
      {/* 프리셋을 바꾸거나 다시 그릴 때 캔버스를 새로 만들어 처음부터 시작한다 */}
      <RouteDrawingCanvas key={`${preset}-${play}`} preset={preset} lineStyle={LINE}
        projected={route.projected} cumulative={route.cumulative} totalDistance={route.total} fullPath={route.path}
        recordDistanceMeters={meters} groupTransform={transform} selectionBounds={null}
        playing={playing && !still} pauseAnimation={!focused || !active} playToken={play} onProgressSample={ignore}
        routeScale={one} routeRotationDeg={zero} kmLabels={false} videoRate={loop} />
    </View>
  );
});
