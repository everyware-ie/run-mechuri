import type { RunMapPage, RunPoint } from '../../modules/run-tracking/src/RunTracking';

export type RunMapData = { revision: string | null; runId: string | null; points: RunPoint[]; position: RunPoint | null };
export const emptyRunMap: RunMapData = { revision: null, runId: null, points: [], position: null };

// Reject out-of-order pages; a native engine replacement (including recovery of
// the same run) always resets the cursor so an old route cannot be appended.
export function mergeMapPage(previous: RunMapData, page: RunMapPage, now = Date.now() / 1000): RunMapData {
  const reset = page.reset || page.revision !== previous.revision || page.runId !== previous.runId;
  const base = reset ? [] : previous.points;
  if (page.fromIndex !== base.length || page.nextIndex !== page.fromIndex + page.points.length) throw new Error('지도 좌표를 다시 불러오는 중이에요.');
  // Losing GPS freshness must not remove a map the user is exploring. Keep
  // the last real position in this context; the view labels it stale after 15s.
  // The first recording callback can lag after Start. Carry only a fresh
  // prepared position into a new run, never a previous run or recovered route.
  const age = previous.position ? now - previous.position.time : Infinity;
  const starting = previous.runId === null && page.runId !== null && age >= -2 && age <= 15;
  const position = page.position ?? (reset && !starting ? null : previous.position);
  const samePosition = previous.position?.time === position?.time && previous.position?.latitude === position?.latitude && previous.position?.longitude === position?.longitude;
  if (!reset && !page.points.length && samePosition) return previous;
  return { revision: page.revision, runId: page.runId, points: page.points.length ? [...base, ...page.points] : base, position };
}

// Thin only the map drawing, never recorded coordinates or metric calculations.
// Iterative Douglas–Peucker retains corners and both ends, within 2 metres.
function simplify(points: RunPoint[]): RunPoint[] {
  if (points.length < 3) return points;
  const xy = points.map(point => toLocal(points[0], point));
  const keep = new Set([0, points.length - 1]);
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [first, last] = stack.pop()!;
    const a = xy[first], b = xy[last], dx = b.x - a.x, dy = b.y - a.y, length = dx * dx + dy * dy;
    let farthest = -1, max = 4;
    for (let index = first + 1; index < last; index++) {
      const p = xy[index], t = length ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length)) : 0;
      const distance = (p.x - a.x - t * dx) ** 2 + (p.y - a.y - t * dy) ** 2;
      if (distance > max) { max = distance; farthest = index; }
    }
    if (farthest >= 0) { keep.add(farthest); stack.push([first, farthest], [farthest, last]); }
  }
  return [...keep].sort((a, b) => a - b).map(index => points[index]);
}
export function mapSegments(points: RunPoint[]): RunPoint[][] {
  const segments: RunPoint[][] = [];
  let current: RunPoint[] = [];
  for (const point of points) {
    if (!Number.isFinite(point.latitude) || !Number.isFinite(point.longitude) || Math.abs(point.latitude) > 90 || Math.abs(point.longitude) > 180) { current = []; continue; }
    if (!current.length || current[current.length - 1].segment !== point.segment) { current = []; segments.push(current); }
    current.push(point);
  }
  return segments.map(simplify);
}

// Fit-to-coordinates otherwise zooms a stationary GPS trace down to individual
// buildings. Keep a street-level minimum for single points and very short runs.
export function shortRouteRegion(points: RunPoint[]) {
  if (!points.length) return null;
  let south = Infinity, north = -Infinity, west = Infinity, east = -Infinity;
  const origin = points[0].longitude;
  for (const point of points) {
    const offset = wrapLongitude(point.longitude - origin);
    south = Math.min(south, point.latitude);
    north = Math.max(north, point.latitude);
    west = Math.min(west, offset);
    east = Math.max(east, offset);
  }
  const latitude = (south + north) / 2;
  const minimumLatitude = 0.003;
  const minimumLongitude = minimumLatitude / Math.max(0.1, Math.cos(latitude * Math.PI / 180));
  if (north - south > minimumLatitude || east - west > minimumLongitude) return null;
  return { latitude, longitude: wrapLongitude(origin + (west + east) / 2), latitudeDelta: Math.max(minimumLatitude, (north - south) * 1.5), longitudeDelta: Math.max(minimumLongitude, (east - west) * 1.5) };
}

export type LocalPoint = { x: number; y: number };
export type MapOrigin = { latitude: number; longitude: number };
/** 화면 가운데가 원점에서 몇 m 떨어졌는지와 화면 1pt가 몇 m인지. */
export type MapCamera = { x: number; y: number; metersPerPixel: number };

const METERS_PER_DEGREE = 111_320;
/** 두 지도 렌더러의 시작 범위. Apple 지도에서는 약 0.004도다. */
export const FOLLOW_SPAN_METERS = 450;
export const FOLLOW_LATITUDE_DELTA = FOLLOW_SPAN_METERS / METERS_PER_DEGREE;
/** 아주 짧은 기록이나 한 점만 있어도 건물 하나 크기로 확대하지 않는다. */
const FIT_MIN_SPAN_METERS = 330;
const MIN_SPAN_METERS = 80;
const MAX_SPAN_METERS = 40_000;

function wrapLongitude(degrees: number) {
  if (degrees > 180) return degrees - 360;
  if (degrees < -180) return degrees + 360;
  return degrees;
}

// 기준 위치에서 동쪽과 남쪽으로 떨어진 거리를 m로 나타낸다.
export function toLocal(origin: MapOrigin, point: MapOrigin): LocalPoint {
  return {
    x: wrapLongitude(point.longitude - origin.longitude) * METERS_PER_DEGREE * Math.cos(origin.latitude * Math.PI / 180),
    y: (origin.latitude - point.latitude) * METERS_PER_DEGREE,
  };
}

export function followCamera(center: LocalPoint, height: number): MapCamera {
  return { x: center.x, y: center.y, metersPerPixel: FOLLOW_SPAN_METERS / height };
}
/** 경로 전체가 여백 안에 들어오게 맞춘다. */
export function fitCamera(points: LocalPoint[], width: number, height: number, padding = 40): MapCamera | null {
  if (!points.length) return null;
  let west = Infinity, east = -Infinity, north = Infinity, south = -Infinity;
  for (const p of points) { west = Math.min(west, p.x); east = Math.max(east, p.x); north = Math.min(north, p.y); south = Math.max(south, p.y); }
  const metersPerPixel = Math.max(
    (east - west) / Math.max(1, width - padding * 2),
    (south - north) / Math.max(1, height - padding * 2),
    FIT_MIN_SPAN_METERS / height,
  );
  return { x: (west + east) / 2, y: (north + south) / 2, metersPerPixel };
}
/** 손가락이 움직인 만큼 그림이 따라 움직인다. */
export function panCamera(camera: MapCamera, dx: number, dy: number): MapCamera {
  return { ...camera, x: camera.x - dx * camera.metersPerPixel, y: camera.y - dy * camera.metersPerPixel };
}
/** 두 손가락 사이의 지점을 고정한 채 확대·축소한다. */
export function zoomCamera(
  camera: MapCamera, ratio: number, focalX: number, focalY: number, width: number, height: number, overviewScale = 0,
): MapCamera {
  if (!(ratio > 0)) return camera;
  const maxScale = Math.max(MAX_SPAN_METERS / height, overviewScale);
  const metersPerPixel = Math.min(maxScale, Math.max(MIN_SPAN_METERS / height, camera.metersPerPixel / ratio));
  const shift = camera.metersPerPixel - metersPerPixel;
  return { x: camera.x + (focalX - width / 2) * shift, y: camera.y + (focalY - height / 2) * shift, metersPerPixel };
}
export function toScreen(camera: MapCamera, point: LocalPoint, width: number, height: number) {
  return { x: width / 2 + (point.x - camera.x) / camera.metersPerPixel, y: height / 2 + (point.y - camera.y) / camera.metersPerPixel };
}

const SCALE_STEPS = [1, 2, 5, 10];
function niceMeters(minimum: number) {
  const magnitude = 10 ** Math.floor(Math.log10(Math.max(10, minimum)));
  const step = SCALE_STEPS.find(value => value * magnitude >= minimum) ?? 10;
  return step * magnitude;
}
/** 축척 막대. 화면에서 56pt 이상인 가장 짧은 딱 떨어지는 거리. */
export function scaleBar(metersPerPixel: number) {
  const meters = niceMeters(56 * metersPerPixel);
  return { meters, width: meters / metersPerPixel, label: meters >= 1000 ? `${meters / 1000}km` : `${meters}m` };
}
/** 배경 점 격자. 원점에 붙어 있어 지도를 움직이면 같이 움직인다. 점 사이는 32pt 이상. */
export function gridDots(camera: MapCamera, width: number, height: number) {
  const step = niceMeters(32 * camera.metersPerPixel);
  const left = camera.x - width / 2 * camera.metersPerPixel, top = camera.y - height / 2 * camera.metersPerPixel;
  const right = camera.x + width / 2 * camera.metersPerPixel, bottom = camera.y + height / 2 * camera.metersPerPixel;
  const dots: LocalPoint[] = [];
  for (let x = Math.ceil(left / step) * step; x <= right; x += step) {
    for (let y = Math.ceil(top / step) * step; y <= bottom; y += step) dots.push(toScreen(camera, { x, y }, width, height));
  }
  return dots;
}
