import { Component, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Svg, { Circle, G, Path } from 'react-native-svg';
import { SymbolView } from 'expo-symbols';
import { Colors, Fonts } from '@/constants/theme';
import {
  fitCamera, followCamera, gridDots, mapSegments, panCamera, scaleBar, toLocal, toScreen, zoomCamera,
  type MapCamera, type MapOrigin,
} from '@/lib/tracking-map';
import type { RunPoint } from '../../modules/run-tracking/src/RunTracking';

// FRD: internal-run-tracking §1-2 러닝 지도
// 지도 배경 없이 경로, 출발·종료, 현재 위치만 그린다(2026-12-05). 길 이름, 역 이름, 가게처럼
// 위치를 알아볼 수 있는 것을 화면에 두지 않고, 지도 서비스에 위치를 보내지도 않는다.
// 준비·측정 중에는 현재 위치를 따라가며 위아래 약 450m로 보이고, 기록 상세는 경로 전체에 맞춘다.
// 한 손가락으로 옮기고 두 손가락으로 확대한다. 손으로 움직이면 따라가기를 멈춘다.

const GRID_DOT = 'rgba(237,241,245,0.1)';

type Props = { points: RunPoint[]; position?: RunPoint | null; overview?: boolean; visible: boolean; clock?: number; height?: number; unavailable?: boolean };
export function RunMap(props: Props) {
  const [active, setActive] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const listener = AppState.addEventListener('change', state => setActive(state === 'active'));
    return () => listener.remove();
  }, []);
  if (!props.visible || !active) return <View style={[mapUI.frame, { height: props.height ?? 260 }]} />;
  return <MapBoundary><RunMapContent {...props} /></MapBoundary>;
}
function RunMapContent({ points, position, overview = false, clock = 0, height = 260, unavailable }: Props) {
  const segments = useMemo(() => mapSegments(points), [points]);
  const start = segments[0]?.[0];
  const end = segments[segments.length - 1]?.at(-1);
  const center = overview ? start : position ?? end;
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [origin, setOrigin] = useState<MapOrigin | null>(null);
  const [camera, setCamera] = useState<MapCamera | null>(null);
  const [follow, setFollow] = useState(true);

  // 처음 본 위치를 원점으로 고정한다. 원점이 바뀌면 격자와 경로가 한꺼번에 튄다.
  if (!origin && center) setOrigin({ latitude: center.latitude, longitude: center.longitude });
  const local = useMemo(() => origin ? segments.map(segment => segment.map(point => toLocal(origin, point))) : [], [origin, segments]);
  const target = origin && center ? toLocal(origin, center) : null;
  if (!camera && target && size.width > 0) {
    setCamera(overview ? fitCamera(local.flat(), size.width, size.height) ?? followCamera(target, size.height) : followCamera(target, size.height));
  } else if (camera && follow && !overview && target && (camera.x !== target.x || camera.y !== target.y)) {
    setCamera({ ...camera, x: target.x, y: target.y });
  }

  if (!center || unavailable) return <View style={[mapUI.frame, mapUI.placeholder, { height: overview && !center ? 88 : height }]}>
    <SymbolView name="location.slash" size={25} tintColor={Colors.textMuted} />
    <Text style={mapUI.message}>{unavailable ? '개발 앱을 업데이트하면 지도를 볼 수 있어요.' : overview ? '저장된 위치가 없어요.' : 'GPS가 준비되면 현재 위치가 보여요.'}</Text>
  </View>;

  const { width, height: inner } = size;
  // onChange는 직전 이벤트와의 차이를 준다. 두 손가락으로 옮기면서 확대해도 둘이 같은 카메라를 이어서 바꾼다.
  const pan = Gesture.Pan().runOnJS(true).minDistance(4)
    .onStart(() => setFollow(false))
    .onChange(e => setCamera(c => c && panCamera(c, e.changeX, e.changeY)));
  const pinch = Gesture.Pinch().runOnJS(true)
    .onStart(() => setFollow(false))
    .onChange(e => setCamera(c => c && zoomCamera(c, e.scaleChange, e.focalX, e.focalY, width, inner)));

  const stale = !overview && clock - center.time > 15;
  const screen = (point: { x: number; y: number }) => toScreen(camera!, point, width, inner);
  const routes = camera ? local.filter(segment => segment.length > 1).map(segment => segment.map(screen).map((p, index) => `${index ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('')) : [];
  const dots = camera ? gridDots(camera, width, inner).map(p => `M${p.x.toFixed(1)} ${p.y.toFixed(1)}h0.01`).join('') : '';
  const startAt = camera && local[0]?.[0] ? screen(local[0][0]) : null;
  const endAt = camera && overview && end && end !== start ? screen(local[local.length - 1].at(-1)!) : null;
  const here = camera && !overview && position && origin ? screen(toLocal(origin, position)) : null;
  const scale = camera ? scaleBar(camera.metersPerPixel) : null;

  return <GestureDetector gesture={Gesture.Simultaneous(pan, pinch)}>
    <View style={[mapUI.frame, mapUI.canvas, { height }]}
      accessible accessibilityLabel={overview ? '저장한 러닝 경로' : stale ? '마지막 확인 위치와 러닝 경로' : '현재 위치와 러닝 경로'}>
      <View style={StyleSheet.absoluteFill} onLayout={e => setSize({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}>
        {camera && width > 0 ? <Svg width={width} height={inner}>
          <Path d={dots} stroke={GRID_DOT} strokeWidth={2} strokeLinecap="round" />
          {routes.map((d, index) => <G key={index}>
            <Path d={d} stroke={Colors.accent} strokeOpacity={0.22} strokeWidth={10} strokeLinecap="round" strokeLinejoin="round" fill="none" />
            <Path d={d} stroke={Colors.accent} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          </G>)}
          {startAt ? <Circle cx={startAt.x} cy={startAt.y} r={6} fill={Colors.bg} stroke={Colors.accent} strokeWidth={3} /> : null}
          {endAt ? <Circle cx={endAt.x} cy={endAt.y} r={6} fill={Colors.lineWarm} stroke={Colors.bg} strokeWidth={2} /> : null}
          {here ? <G opacity={stale ? 0.55 : 1}>
            <Circle cx={here.x} cy={here.y} r={15} fill={Colors.accent} fillOpacity={0.2} />
            <Circle cx={here.x} cy={here.y} r={7} fill={Colors.accent} stroke="white" strokeWidth={2} />
          </G> : null}
        </Svg> : null}
      </View>
      {scale ? <View style={mapUI.scale} pointerEvents="none">
        <Text style={mapUI.caption}>{scale.label}</Text>
        <View style={[mapUI.scaleBar, { width: scale.width }]} />
      </View> : null}
      {!overview ? <>
        {stale ? <View style={mapUI.stale} pointerEvents="none"><Text style={mapUI.caption}>마지막 확인 위치</Text></View> : null}
        <Pressable accessibilityRole="button" accessibilityLabel="현재 위치로 돌아가기" onPress={() => setFollow(true)} style={mapUI.recenter}>
          <SymbolView name={follow ? 'location.fill' : 'location'} size={19} tintColor={follow ? Colors.accent : Colors.text} />
        </Pressable>
      </> : null}
    </View>
  </GestureDetector>;
}
class MapBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed ? <View style={[mapUI.frame, mapUI.placeholder, { height: 260 }]}><Text style={mapUI.message}>지도를 표시하지 못했어요.{ '\n' }러닝 측정과 저장은 계속할 수 있어요.</Text></View> : this.props.children;
  }
}
const mapUI = StyleSheet.create({
  frame: { borderRadius: 24, overflow: 'hidden', backgroundColor: Colors.bgCard, borderWidth: 1, borderColor: Colors.border },
  canvas: { backgroundColor: Colors.bg },
  placeholder: { justifyContent: 'center', alignItems: 'center', padding: 24, gap: 14 },
  message: { color: Colors.textMuted, fontFamily: Fonts.sans, fontSize: 13, lineHeight: 20, textAlign: 'center' },
  recenter: { position: 'absolute', right: 12, bottom: 14, width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.bgCard, borderWidth: 1, borderColor: Colors.borderStrong },
  stale: { position: 'absolute', top: 12, left: 12, backgroundColor: Colors.bgCard, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 7 },
  scale: { position: 'absolute', left: 16, bottom: 16, gap: 4 },
  scaleBar: { height: 2, borderRadius: 1, backgroundColor: Colors.textMuted },
  caption: { color: Colors.textMuted, fontFamily: Fonts.sans, fontSize: 11 },
});
