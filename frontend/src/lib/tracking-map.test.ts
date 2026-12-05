import { emptyRunMap, fitCamera, followCamera, gridDots, mapSegments, mergeMapPage, panCamera, scaleBar, shortRouteRegion, toLocal, toScreen, zoomCamera } from './tracking-map';
import type { RunMapPage, RunPoint } from '../../modules/run-tracking/src/RunTracking';
const p = (latitude: number, longitude: number, segment = 1): RunPoint => ({ latitude, longitude, time: 1, segment });
const page = (patch: Partial<RunMapPage> = {}): RunMapPage => ({ revision: 'a', runId: 'run', reset: true, fromIndex: 0, nextIndex: 1, total: 1, points: [p(37, 127)], position: p(37, 127), ...patch });
test('incremental pages retain the route; unchanged polls do not redraw it', () => {
  const first = mergeMapPage(emptyRunMap, page());
  const second = mergeMapPage(first, page({ reset: false, fromIndex: 1, nextIndex: 2, total: 2, points: [p(37.001, 127)] }));
  expect(second.points).toHaveLength(2);
  expect(mergeMapPage(second, page({ reset: false, fromIndex: 2, nextIndex: 2, total: 2, points: [] }))).toBe(second);
});
test('recovering the same record replaces old coordinates and rejects missing pages', () => {
  const first = mergeMapPage(emptyRunMap, page());
  expect(mergeMapPage(first, page({ revision: 'b', points: [], nextIndex: 0, total: 0, position: null })).points).toEqual([]);
  expect(() => mergeMapPage(first, page({ reset: false, fromIndex: 2, nextIndex: 3 }))).toThrow();
});
test('pause/gap and invalid coordinates never become joining lines', () => {
  const segments = mapSegments([p(37, 127), p(37.001, 127), p(37.002, 127, 2), p(NaN, 127, 2), p(37.003, 127, 2)]);
  expect(segments.map(s => s.length)).toEqual([2, 1, 1]);
});
test('map thinning keeps corners, segment endpoints and original points untouched', () => {
  const route = [p(37, 127), p(37.00001, 127), p(37.001, 127), p(37.001, 127.001), p(37.001, 127.002)];
  const copy = JSON.stringify(route);
  const [segment] = mapSegments(route);
  expect(segment).toEqual([route[0], route[2], route[4]]);
  expect(JSON.stringify(route)).toBe(copy);
});

test('a GPS readiness timeout retains the actual last position, until context reset', () => {
  const first = mergeMapPage(emptyRunMap, page({ runId: null, points: [], nextIndex: 0, total: 0 }));
  expect(mergeMapPage(first, page({ runId: null, reset: false, fromIndex: 0, nextIndex: 0, total: 0, points: [], position: null }))).toBe(first);
  expect(mergeMapPage(first, page({ runId: null, revision: 'b', points: [], nextIndex: 0, total: 0, position: null })).position).toBeNull();
});

test('start retains a fresh prepared position while waiting for the first sample, not on recovery', () => {
  const prepared = mergeMapPage(emptyRunMap, page({ runId: null, points: [], nextIndex: 0, total: 0 }));
  const start = page({ revision: 'b', points: [], nextIndex: 0, total: 0, position: null });
  expect(mergeMapPage(prepared, start, 10).position).toBe(prepared.position);
  expect(mergeMapPage(prepared, start, 20).position).toBeNull();
  expect(mergeMapPage(prepared, start, -10).position).toBeNull();
  expect(mergeMapPage({ ...prepared, position: { ...prepared.position!, time: NaN } }, start, 10).position).toBeNull();
  const existing = { ...prepared, runId: 'old' };
  expect(mergeMapPage(existing, start, 10).position).toBeNull();
});

test('route-only map: one point or a tiny route stays near street scale, longer routes fit with padding', () => {
  const origin = { latitude: 37.55, longitude: 127 };
  const one = fitCamera([toLocal(origin, p(37.55, 127))], 350, 230)!;
  expect(one.metersPerPixel * 230).toBeGreaterThanOrEqual(330);
  const route = [p(37.55, 127), p(37.56, 127.01)].map(point => toLocal(origin, point));
  const fit = fitCamera(route, 350, 230)!;
  for (const point of route) {
    const at = toScreen(fit, point, 350, 230);
    expect(at.x).toBeGreaterThanOrEqual(39.9); expect(at.x).toBeLessThanOrEqual(310.1);
    expect(at.y).toBeGreaterThanOrEqual(39.9); expect(at.y).toBeLessThanOrEqual(190.1);
  }
  expect(fitCamera([], 350, 230)).toBeNull();
});
test('route-only map: north is up, east is right, and following shows about 450 m top to bottom', () => {
  const origin = { latitude: 37.55, longitude: 127 };
  const camera = followCamera(toLocal(origin, origin), 260);
  expect(camera.metersPerPixel * 260).toBeCloseTo(450);
  const north = toScreen(camera, toLocal(origin, p(37.551, 127)), 300, 260);
  const east = toScreen(camera, toLocal(origin, p(37.55, 127.001)), 300, 260);
  expect(north.y).toBeLessThan(130); expect(north.x).toBeCloseTo(150);
  expect(east.x).toBeGreaterThan(150); expect(east.y).toBeCloseTo(130);
});
test('route-only map: dragging moves the drawing with the finger and pinching keeps the focal point still', () => {
  const camera = { x: 0, y: 0, metersPerPixel: 2 };
  const point = { x: 100, y: -40 };
  const before = toScreen(camera, point, 300, 200);
  const moved = toScreen(panCamera(camera, 15, -10), point, 300, 200);
  expect(moved.x - before.x).toBeCloseTo(15); expect(moved.y - before.y).toBeCloseTo(-10);
  const zoomed = zoomCamera(camera, 2, before.x, before.y, 300, 200);
  expect(zoomed.metersPerPixel).toBeCloseTo(1);
  const after = toScreen(zoomed, point, 300, 200);
  expect(after.x).toBeCloseTo(before.x); expect(after.y).toBeCloseTo(before.y);
  expect(zoomCamera(camera, 1000, 150, 100, 300, 200).metersPerPixel * 200).toBeCloseTo(80);
  expect(zoomCamera(camera, 0, 150, 100, 300, 200)).toBe(camera);
});
test('route-only map: the scale bar is a round distance and grid dots stay at least 32 pt apart', () => {
  expect(scaleBar(450 / 260)).toMatchObject({ meters: 100, label: '100m' });
  expect(scaleBar(30).label).toBe('2km');
  const dots = gridDots({ x: 0, y: 0, metersPerPixel: 450 / 260 }, 300, 260);
  expect(dots.length).toBeGreaterThan(0);
  const xs = [...new Set(dots.map(dot => Math.round(dot.x)))].sort((a, b) => a - b);
  expect(xs[1] - xs[0]).toBeGreaterThanOrEqual(32);
});

test('tiny and single-point routes stay at street scale; larger routes use full extent fitting', () => {
  const one = shortRouteRegion([p(37.55, 127)])!;
  expect(one.latitude).toBe(37.55);
  expect(one.latitudeDelta).toBeGreaterThanOrEqual(0.003);
  const short = shortRouteRegion([p(37.55, 127), p(37.55002, 127.00003)])!;
  expect(short.latitudeDelta).toBeGreaterThanOrEqual(0.003);
  expect(shortRouteRegion([p(37.55, 127), p(37.57, 127)])).toBeNull();
  expect(shortRouteRegion([])).toBeNull();
});

test('route-only map: a long recording fits fully and can zoom back out to that extent', () => {
  const points = [{ x: 0, y: 0 }, { x: 2_000, y: 60_000 }];
  const fit = fitCamera(points, 350, 230)!;
  expect(toScreen(fit, points[0], 350, 230).y).toBeCloseTo(40);
  expect(toScreen(fit, points[1], 350, 230).y).toBeCloseTo(190);

  const zoomed = zoomCamera(fit, 2, 175, 115, 350, 230, fit.metersPerPixel);
  expect(zoomed.metersPerPixel).toBeCloseTo(fit.metersPerPixel / 2);
  expect(zoomCamera(zoomed, 0.5, 175, 115, 350, 230, fit.metersPerPixel)).toEqual(fit);
});

test('crossing the antimeridian in either direction keeps a short route at street scale', () => {
  const west = p(-16.8, 179.9999);
  const east = p(-16.8, -179.9999);
  const bend = p(-16.7999, -179.99995);
  const projected = toLocal(west, east);
  expect(projected.x).toBeCloseTo(21.32, 1);
  expect(toLocal(east, west).x).toBeCloseTo(-projected.x);

  const route = [west, bend, east];
  expect(mapSegments(route)).toEqual([route]);
  const camera = fitCamera(route.map(point => toLocal(west, point)), 350, 230)!;
  expect(camera.metersPerPixel * 230).toBeCloseTo(330);
  expect(gridDots(camera, 350, 230).length).toBeLessThan(100);

  const region = shortRouteRegion(route)!;
  expect(Math.abs(region.longitude)).toBeCloseTo(180);
  expect(region.longitudeDelta).toBeLessThan(0.004);
});

test('a very wide overview keeps its grid sparse at any fit scale', () => {
  const camera = fitCamera([{ x: 0, y: 0 }, { x: 38_000_000, y: 0 }], 350, 230)!;
  const dots = gridDots(camera, 350, 230);
  expect(dots.length).toBeGreaterThan(0);
  expect(dots.length).toBeLessThan(100);
  expect(scaleBar(camera.metersPerPixel).width).toBeGreaterThanOrEqual(56);
});
