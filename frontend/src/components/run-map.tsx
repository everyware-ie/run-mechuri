import { Component, useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import MapView, { Marker, Polyline } from 'react-native-maps';
import Svg, { Circle, G, Path } from 'react-native-svg';
import { SymbolView } from 'expo-symbols';
import { RunMapDisplaySheet } from '@/components/run-map-display-sheet';
import { Colors, FontSize, Fonts } from '@/constants/theme';
import { runMapDisplayStore, useRunMapDisplay, type RunMapDisplay } from '@/lib/run-map-display-store';
import {
  FOLLOW_LATITUDE_DELTA, fitCamera, followCamera, gridDots, mapSegments, panCamera, scaleBar,
  shortRouteRegion, toLocal, toScreen, zoomCamera, type MapCamera, type MapOrigin,
} from '@/lib/tracking-map';
import type { RunPoint } from '../../modules/run-tracking/src/RunTracking';

const GRID_DOT = 'rgba(237,241,245,0.1)';
const TRANSIT_POINTS: NonNullable<ComponentProps<typeof MapView>['pointsOfInterestFilter']> = ['publicTransport'];

type Props = {
  points: RunPoint[];
  position?: RunPoint | null;
  overview?: boolean;
  visible: boolean;
  clock?: number;
  /** 'fill'이면 남는 높이를 다 쓴다 */
  height?: number | 'fill';
  unavailable?: boolean;
};

type MapContentProps = {
  segments: RunPoint[][];
  start: RunPoint | undefined;
  end: RunPoint | undefined;
  position: RunPoint | null;
  center: RunPoint;
  overview: boolean;
  stale: boolean;
};

const frameSize = (height: number | 'fill') => (height === 'fill' ? { flex: 1, minHeight: 220 } : { height });

export function RunMap({ visible, height = 260, ...props }: Props) {
  const [active, setActive] = useState(AppState.currentState === 'active');
  const display = useRunMapDisplay();
  useEffect(() => {
    const listener = AppState.addEventListener('change', state => setActive(state === 'active'));
    return () => listener.remove();
  }, []);

  if (!visible || !active || display === null) return <View style={[mapUI.frame, frameSize(height)]} />;
  return <VisibleRunMap {...props} height={height} display={display} />;
}

function VisibleRunMap({
  points, position = null, overview = false, clock = 0, height, unavailable, display,
}: Omit<Props, 'visible' | 'height'> & { height: number | 'fill'; display: RunMapDisplay }) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const segments = useMemo(() => mapSegments(points), [points]);
  const start = segments[0]?.[0];
  const end = segments.at(-1)?.at(-1);
  const center = overview ? start : position ?? end;
  const routeOnly = display === 'route';
  const stale = !overview && center != null && clock - center.time > 15;

  return <View style={[mapUI.frame, frameSize(overview && !center ? 88 : height)]}>
    {!center || unavailable ? (
      <MapMessage text={unavailable ? '개발 앱을 업데이트하면 지도를 볼 수 있어요.' : overview ? '저장된 위치가 없어요.' : 'GPS가 준비되면 현재 위치가 보여요.'} />
    ) : (
      <MapBoundary key={routeOnly ? 'route' : 'map'}>
        <MapContent segments={segments} start={start} end={end} position={position}
          center={center} overview={overview} stale={stale} display={display} />
      </MapBoundary>
    )}
    <Pressable accessibilityRole="button" accessibilityLabel="지도 표시 방식" accessibilityState={{ expanded: sheetOpen }}
      onPress={() => setSheetOpen(true)} style={[mapUI.control, mapUI.display]}>
      <SymbolView name="square.2.layers.3d" size={19} tintColor={Colors.text} />
    </Pressable>
    {sheetOpen ? <RunMapDisplaySheet visible selected={display} onSelect={runMapDisplayStore.select}
      onClose={() => setSheetOpen(false)} /> : null}
  </View>;
}

function MapContent({ display, ...props }: MapContentProps & { display: RunMapDisplay }) {
  const [follow, setFollow] = useState(true);
  const [recenterCount, setRecenterCount] = useState(0);
  const routeOnly = display === 'route';
  const { overview, stale } = props;

  return <>
    {routeOnly ? (
      <RouteOnlyMap {...props} follow={follow} setFollow={setFollow} />
    ) : (
      <AppleRunMap {...props} follow={follow} setFollow={setFollow}
        detailed={display === 'detailed'} recenterCount={recenterCount} />
    )}
    {stale ? <View style={mapUI.stale} pointerEvents="none"><Text style={mapUI.caption}>마지막 확인 위치</Text></View> : null}
    {!overview ? <Pressable accessibilityRole="button" accessibilityLabel="현재 위치로 돌아가기"
      onPress={() => {
        setFollow(true);
        setRecenterCount(count => count + 1);
      }} style={[mapUI.control, mapUI.recenter]}>
      <SymbolView name={follow ? 'location.fill' : 'location'} size={19} tintColor={follow ? Colors.accent : Colors.text} />
    </Pressable> : null}
  </>;
}

type RendererProps = MapContentProps & { follow: boolean; setFollow: (follow: boolean) => void };

function AppleRunMap({ segments, start, end, position, center, overview, stale, follow, setFollow, detailed, recenterCount }:
  RendererProps & { detailed: boolean; recenterCount: number }) {
  const map = useRef<MapView>(null);
  const [ready, setReady] = useState(false);
  const fitted = useRef(false);
  const { latitude, longitude } = center;

  useEffect(() => {
    if (!ready) return;
    if (overview) {
      if (fitted.current) return;
      fitted.current = true;
      const coordinates = segments.flat();
      const region = shortRouteRegion(coordinates);
      if (region) map.current?.animateToRegion(region, 0);
      else map.current?.fitToCoordinates(coordinates, { edgePadding: { top: 40, bottom: 40, left: 40, right: 40 }, animated: false });
    } else if (follow) {
      map.current?.animateCamera({ center: { latitude, longitude } }, { duration: 350 });
    }
  }, [ready, overview, segments, follow, latitude, longitude, recenterCount]);

  return <MapView ref={map} style={StyleSheet.absoluteFill} userInterfaceStyle="dark" mapType="standard"
    initialRegion={{ latitude, longitude, latitudeDelta: FOLLOW_LATITUDE_DELTA, longitudeDelta: FOLLOW_LATITUDE_DELTA }}
    showsUserLocation={false} showsMyLocationButton={false} showsCompass={false} rotateEnabled={false} pitchEnabled={false}
    showsPointsOfInterests={detailed} pointsOfInterestFilter={detailed ? undefined : TRANSIT_POINTS}
    onMapReady={() => setReady(true)} onPanDrag={() => setFollow(false)}
    onTouchMove={() => setFollow(false)} onDoublePress={() => setFollow(false)}
    accessibilityLabel={overview ? '저장한 러닝 경로 지도' : '현재 위치와 러닝 경로 지도'}>
    {segments.map((segment, index) => segment.length > 1 ? <Polyline key={index} coordinates={segment}
      strokeColor={Colors.accent} strokeWidth={4} lineCap="round" lineJoin="round" /> : null)}
    {start ? <Marker coordinate={start} title="러닝 시작" zIndex={1} pinColor={Colors.accent} /> : null}
    {!overview && position ? <Marker key={stale ? 'stale' : 'fresh'} coordinate={position} anchor={{ x: 0.5, y: 0.5 }}
      title={stale ? '마지막 확인 위치' : '현재 위치'} zIndex={2} tracksViewChanges={false}>
      <View style={[mapUI.positionHalo, stale && { opacity: 0.55 }]}><View style={mapUI.positionDot} /></View>
    </Marker> : null}
    {overview && end && end !== start ? <Marker coordinate={end} title="러닝 종료" pinColor={Colors.lineWarm} /> : null}
  </MapView>;
}

function RouteOnlyMap({ segments, start, end, position, center, overview, stale, follow, setFollow }: RendererProps) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [origin] = useState<MapOrigin>(() => ({ latitude: center.latitude, longitude: center.longitude }));
  const [camera, setCamera] = useState<MapCamera | null>(null);

  const local = useMemo(() => segments.map(segment => segment.map(point => toLocal(origin, point))), [origin, segments]);
  const { width, height: inner } = size;
  const overviewCamera = useMemo(
    () => overview && width > 0 && inner > 0 ? fitCamera(local.flat(), width, inner) : null,
    [overview, local, width, inner],
  );
  const target = toLocal(origin, center);
  if (!camera && width > 0 && inner > 0) {
    setCamera(overviewCamera ?? followCamera(target, inner));
  } else if (camera && follow && !overview && (camera.x !== target.x || camera.y !== target.y)) {
    setCamera({ ...camera, x: target.x, y: target.y });
  }

  // onChange는 직전 이벤트와의 차이를 준다. 두 손가락으로 옮기면서 확대해도 둘이 같은 카메라를 이어서 바꾼다.
  const pan = Gesture.Pan().runOnJS(true).minDistance(4)
    .onStart(() => setFollow(false))
    .onChange(e => setCamera(c => c && panCamera(c, e.changeX, e.changeY)));
  const pinch = Gesture.Pinch().runOnJS(true)
    .onStart(() => setFollow(false))
    .onChange(e => setCamera(c => c && zoomCamera(c, e.scaleChange, e.focalX, e.focalY, width, inner, overviewCamera?.metersPerPixel)));

  const screen = (point: { x: number; y: number }) => toScreen(camera!, point, width, inner);
  const routes = camera ? local.filter(segment => segment.length > 1).map(segment => segment.map(screen).map((p, index) => `${index ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('')) : [];
  const dots = camera ? gridDots(camera, width, inner).map(p => `M${p.x.toFixed(1)} ${p.y.toFixed(1)}h0.01`).join('') : '';
  const startAt = camera && local[0]?.[0] ? screen(local[0][0]) : null;
  const endAt = camera && overview && end && end !== start ? screen(local[local.length - 1].at(-1)!) : null;
  const here = camera && !overview && position ? screen(toLocal(origin, position)) : null;
  const scale = camera ? scaleBar(camera.metersPerPixel) : null;

  return <GestureDetector gesture={Gesture.Simultaneous(pan, pinch)}>
    <View style={[StyleSheet.absoluteFill, mapUI.canvas]}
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
    </View>
  </GestureDetector>;
}

function MapMessage({ text }: { text: string }) {
  return <View style={mapUI.placeholder}>
    <SymbolView name="location.slash" size={25} tintColor={Colors.textMuted} />
    <Text style={mapUI.message}>{text}</Text>
  </View>;
}

class MapBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed ? <MapMessage text={'지도를 표시하지 못했어요.\n러닝 측정과 저장은 계속할 수 있어요.'} /> : this.props.children;
  }
}

const mapUI = StyleSheet.create({
  frame: { borderRadius: 24, overflow: 'hidden', backgroundColor: Colors.bgCard, borderWidth: 1, borderColor: Colors.border },
  canvas: { backgroundColor: Colors.bg },
  placeholder: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 58, gap: 12 },
  message: { color: Colors.textMuted, fontFamily: Fonts.sans, fontSize: FontSize.note, lineHeight: 21, textAlign: 'center' },
  control: { position: 'absolute', right: 12, width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.bgCard, borderWidth: 1, borderColor: Colors.borderStrong },
  display: { top: 12 },
  recenter: { bottom: 14 },
  positionHalo: { width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(255,90,43,0.2)', justifyContent: 'center', alignItems: 'center' },
  positionDot: { width: 14, height: 14, borderRadius: 7, backgroundColor: Colors.accent, borderWidth: 2, borderColor: 'white' },
  stale: { position: 'absolute', top: 12, left: 12, backgroundColor: Colors.bgCard, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 7 },
  scale: { position: 'absolute', left: 12, bottom: 12, gap: 4, paddingHorizontal: 4, paddingVertical: 3, borderRadius: 4, backgroundColor: Colors.bg },
  scaleBar: { height: 2, borderRadius: 1, backgroundColor: Colors.textMuted },
  caption: { color: Colors.textMuted, fontFamily: Fonts.sans, fontSize: FontSize.badge },
});
