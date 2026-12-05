// 새 프리셋 후보의 그리기 코드(탐색용, 2026-12-02). 시안 docs/design/preset-references.html(phs00/docs/preset-references)의
// 함수 본문을 거의 그대로 옮겼다. ctx는 브라우저 캔버스(CanvasRenderingContext2D)와 같은 이름의 함수를 가진 객체다.
// 앱에서는 Skia 위에 같은 이름을 맞춘 것(preset-candidates.tsx)을, 시안 비교 페이지에서는 브라우저 캔버스를 그대로 넘긴다.
// 그래서 같은 코드를 시안과 나란히 그려 비교할 수 있다.
//
// 시안에서 바꾼 것은 넣는 값뿐이다.
// - 색(CUR), 파스텔 다섯 색(PALETTE), km 경계(BOUNDS)와 글자, 그리기 시간(DRAW), 선 두께 비율(ws), 속도(PACE)를 env로 받는다
// - 낮 배경용 분기(day)는 쓰지 않는다. 어두운 밑선과 받침을 두지 않기로 했다(불빛 러너 2026-12-01)
// - 빛 세 겹(glow)은 보통 합성으로 그리고, 겹이 겹칠 때 가산 합성과 같은 밝기가 되도록 불투명도를 나눈다(불빛 러너와 같다)
// 나머지 가산 합성('lighter')은 앱의 ctx가 처리한다. 빛 번짐(그러데이션)은 가산, 선과 점은 보통 합성으로 그린다.

export type RGB = number[];
export type Geo = { P: number[][]; C: number[]; L: number };
export type PixelCells = { cell: number; list: { i: number; j: number; a: number; r: number }[] };
export type CandidateEnv = {
  DRAW: number;
  /** 구간 경계(경로 비율). 마지막은 1. */
  BOUNDS: number[];
  /** 마지막을 뺀 경계의 거리 글자. */
  LABELS: string[];
  CUR: { line: RGB; glow: RGB; core: RGB };
  /** 오렌지, 민트, 하늘, 분홍, 보라 */
  PAL: RGB[];
  /** 선 두께 비율 */
  ws: number;
  /** 속도 굵기: 경로 비율 0~1을 등분한 자리의 0(빠름)~1(느림). 비어 있으면 0.5 */
  pace: number[];
  px: PixelCells | null;
  /**
   * 간격과 길이의 기준 길이. 시안은 발자국 간격, 등 간격, 꼬리 길이를 예시 경로 길이(1080 폭에서 약 2016px)의 몇 %로 정했다.
   * 앱은 경로마다 길이가 달라 그대로 쓰면 긴 경로에서 성기게 보인다. 시안 예시 경로 길이를 기준으로 고정한다(LREF_PX).
   */
  LREF: number;
};
/** 시안 예시 경로의 길이(1080×1920 캔버스). 시안과 같은 촘촘함을 내는 기준. */
export const LREF_PX = 2016;
export type CandidateDraw = (ctx: any, g: Geo, p: number, tf: number, s: number, E: CandidateEnv) => void;

export function rgba(c: RGB, a: number) {
  'worklet';
  return `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${Math.max(0, Math.min(1, a)).toFixed(4)})`;
}
export function ease(t: number) {
  'worklet';
  return 1 - Math.pow(1 - t, 3);
}
function idx(g: Geo, d: number) {
  'worklet';
  let lo = 0, hi = g.C.length - 1;
  while (lo < hi - 1) { const m = (lo + hi) >> 1; if (g.C[m] <= d) lo = m; else hi = m; }
  return lo;
}
export function at(g: Geo, d: number) {
  'worklet';
  d = Math.max(0, Math.min(g.L, d));
  const i = idx(g, d), seg = g.C[i + 1] - g.C[i] || 1, t = (d - g.C[i]) / seg;
  return [g.P[i][0] + (g.P[i + 1][0] - g.P[i][0]) * t, g.P[i][1] + (g.P[i + 1][1] - g.P[i][1]) * t];
}
function path(ctx: any, g: Geo, d0: number, d1: number) {
  'worklet';
  d0 = Math.max(0, d0); d1 = Math.min(g.L, d1);
  if (d1 <= d0) return false;
  const a = at(g, d0);
  ctx.moveTo(a[0], a[1]);
  for (let i = idx(g, d0) + 1; i < g.P.length && g.C[i] < d1; i++) ctx.lineTo(g.P[i][0], g.P[i][1]);
  const b = at(g, d1);
  ctx.lineTo(b[0], b[1]);
  return true;
}
function stroke(ctx: any, g: Geo, d0: number, d1: number, w: number, color: string) {
  'worklet';
  ctx.beginPath();
  if (!path(ctx, g, d0, d1)) return;
  ctx.lineWidth = w; ctx.strokeStyle = color; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke();
}
/** 시안의 glow(): 같은 선을 굵기만 바꿔 세 번(6.5배 4.5%, 3.6배 9%, 2배 20%에 세기를 곱함). 보통 합성으로 가산 합과 같게. */
function glow(ctx: any, g: Geo, d0: number, d1: number, w: number, k: number, E: CandidateEnv) {
  'worklet';
  if (k <= 0) return;
  const A = [0.045 * k, 0.09 * k, 0.2 * k], wide = Math.min(0.95, A[0]), mid = Math.min(0.95, wide + A[1]), near = Math.min(0.98, mid + A[2]);
  const alphas = [wide, 1 - (1 - mid) / (1 - wide), 1 - (1 - near) / (1 - mid)];
  ctx.save(); ctx.globalCompositeOperation = 'source-over';
  [[6.5, alphas[0]], [3.6, alphas[1]], [2, alphas[2]]].forEach(([m, a]) => stroke(ctx, g, d0, d1, w * m * E.ws, rgba(E.CUR.glow, a)));
  ctx.restore();
}
/** 시안 그대로의 가산 빛 세 겹. 머리 가까이의 짧은 빛에만 쓴다. ctx.additive를 켜면 앱의 ctx도 선을 가산으로 그린다. */
function glowAdd(ctx: any, g: Geo, d0: number, d1: number, w: number, k: number, E: CandidateEnv) {
  'worklet';
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.additive = true;
  [[6.5, 0.045], [3.6, 0.09], [2, 0.2]].forEach(([m, a]) => stroke(ctx, g, d0, d1, w * m * E.ws, rgba(E.CUR.glow, a * k)));
  ctx.additive = false; ctx.restore();
}
function dot(ctx: any, x: number, y: number, r: number, color: string) {
  'worklet';
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill();
}
function rnd(i: number) {
  'worklet';
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}
function tan(g: Geo, d: number) {
  'worklet';
  const a = at(g, d - 1.5), b = at(g, d + 1.5), dx = b[0] - a[0], dy = b[1] - a[1], n = Math.hypot(dx, dy) || 1;
  return [dx / n, dy / n];
}
function STAR(ctx: any, x: number, y: number, r: number, color: string) {
  'worklet';
  ctx.beginPath(); ctx.moveTo(x, y - r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.quadraticCurveTo(x, y, x, y + r); ctx.quadraticCurveTo(x, y, x - r, y); ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.fillStyle = color; ctx.fill();
}
function bitmap(ctx: any, rows: string[], x: number, y: number, px: number, colors: Record<string, string>) {
  'worklet';
  rows.forEach((r, j) => { for (let i = 0; i < r.length; i++) { const c = colors[r[i]]; if (c) { ctx.fillStyle = c; ctx.fillRect(Math.round(x + i * px), Math.round(y + j * px), Math.ceil(px), Math.ceil(px)); } } });
}
function radialFill(ctx: any, x: number, y: number, r: number, stops: [number, string][]) {
  'worklet';
  const rg = ctx.createRadialGradient(x, y, 0, x, y, r);
  stops.forEach(([o, c]) => rg.addColorStop(o, c));
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = rg; ctx.fillRect(x - r, y - r, r * 2, r * 2); ctx.restore();
}
function kmLabel(ctx: any, m: number[], j: number, age: number, s: number, E: CandidateEnv, smallAlpha = 0.62) {
  'worklet';
  ctx.save(); ctx.font = `700 ${(age < 1.2 ? 10.5 : 9.5) * s}px Pretendard, sans-serif`;
  ctx.fillStyle = rgba([255, 255, 255], age < 1.2 ? 1 : smallAlpha); ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 4 * s;
  ctx.fillText(E.LABELS[j] ?? `${j + 1} km`, m[0] + 8 * s, m[1] - 7 * s); ctx.restore();
}
function softHead(ctx: any, g: Geo, d: number, s: number, w: number, E: CandidateEnv) {
  'worklet';
  const T = 0.035 * E.LREF, n = 6, CUR = E.CUR;
  for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n, d0 = d - T + a * T, d1 = d - T + b * T; if (d1 <= 0) continue; stroke(ctx, g, d0, d1, w * (1 + 0.35 * b) * E.ws, rgba(CUR.core, 0.5 + 0.45 * b)); }
  const h = at(g, d), r = 9 * s;
  radialFill(ctx, h[0], h[1], r, [[0, rgba(CUR.core, 0.55)], [0.2, rgba(CUR.glow, 0.3)], [0.55, rgba(CUR.glow, 0.09)], [1, rgba(CUR.glow, 0)]]);
  dot(ctx, h[0], h[1], 1.7 * s, rgba(CUR.core, 1));
}

/* 불빛 러너 B: 불꽃 입자. 머리에서 불티가 튀고 금방 식음 */
export function beaconB(ctx: any, g: Geo, p: number, tf: number, s: number, E: CandidateEnv) {
  'worklet';
  const L = g.L, d = p * L, t = p * E.DRAW + Math.max(0, tf), CUR = E.CUR, DRAW = E.DRAW;
  const warm = tf < 0 ? 0 : ease(Math.min(1, tf / 0.7));
  // 시안은 꼬리 조각마다 빛(가산)과 선을 차례로 그려, 빛이 앞 조각 선 위에 더해져 하얗게 이어진다.
  // 선은 조각마다 머리까지 겹쳐 쌓아 이음매 없이 시안의 밝기(지나온 길 0.5 위에 0.4 → 1)가 되게 하고(불빛 러너 꼬리와 같은 방식),
  // 꼬리 빛은 머리 빛 번짐처럼 가산 합성으로 선 위에 얹는다. 밝은 배경에서는 가산 빛이 사라지고 매끈한 선이 남는다.
  const T = 0.08 * E.LREF, n = 10;
  glow(ctx, g, 0, d, (1.3 + 0.7 * warm) * s, 0.35 + 1.0 * warm, E);
  const base = 0.5 + 0.48 * warm;
  stroke(ctx, g, 0, d, (1.4 + 0.6 * warm) * s * E.ws, rgba(CUR.core, base));
  if (tf < 0 && d > 0) {
    let below = base;
    for (let i = 0; i < n; i++) {
      const a = i / n, b = (i + 1) / n, d0 = d - T + a * T, target = 1 - (1 - base) * (1 - (0.4 + 0.6 * b));
      stroke(ctx, g, d0, d, (1.3 + b * 1.6) * s * E.ws, rgba(CUR.core, below >= 1 ? 0 : 1 - (1 - target) / (1 - below)));
      below = target;
    }
    for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n, d0 = d - T + a * T, d1 = d - T + b * T; if (d1 <= 0) continue; glowAdd(ctx, g, d0, d1, (1.2 + b * 1.6) * s, 0.3 + b, E); }
  }
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
  const spark = (o: number[], i: number, age: number, life: number, sp0: number) => {
    const k = age / life; if (k < 0 || k > 1) return;
    const ang = rnd(i) * Math.PI * 2, sp = sp0 * (0.4 + rnd(i + 0.37)), f = (a: number) => sp * a * (1 - 0.45 * a / life);
    const x = o[0] + Math.cos(ang) * f(age), y = o[1] + Math.sin(ang) * f(age) + 30 * s * age * age;
    const pa = Math.max(0, age - 0.05), px = o[0] + Math.cos(ang) * f(pa), py = o[1] + Math.sin(ang) * f(pa) + 30 * s * pa * pa;
    ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(x, y); ctx.strokeStyle = rgba(k < 0.35 ? CUR.core : CUR.glow, (1 - k) * 0.95); ctx.lineWidth = (0.4 + 1.1 * (1 - k)) * s; ctx.stroke();
  };
  const RATE = 75, LIFE = 0.65, tt = Math.min(t, DRAW);
  for (let i = Math.max(0, Math.floor((t - LIFE) * RATE)); i <= Math.floor(tt * RATE); i++) { const ts = i / RATE; spark(at(g, ts / DRAW * L), i, t - ts, LIFE, 56 * s); }
  if (tf >= 0) { const e = at(g, L); for (let i = 0; i < 44; i++) spark(e, 900 + i, tf - rnd(i + 5) * 0.08, 1.1, 80 * s); }
  ctx.restore();
  const h = at(g, d);
  if (tf < 0) { radialFill(ctx, h[0], h[1], 12 * s, [[0, 'rgba(255,255,255,1)'], [0.3, rgba(CUR.glow, 0.7)], [1, rgba(CUR.glow, 0)]]); dot(ctx, h[0], h[1], 2.4 * s, '#FFFFFF'); }
  else dot(ctx, h[0], h[1], 3 * s, '#FFFFFF');
}

/* 불빛 러너 C: 발자국 잔광. 밟은 자리가 번쩍였다가 은은하게 남음 */
export function beaconC(ctx: any, g: Geo, p: number, tf: number, s: number, E: CandidateEnv) {
  'worklet';
  const L = g.L, d = p * L, t = p * E.DRAW + Math.max(0, tf), CUR = E.CUR, DRAW = E.DRAW;
  if (L <= 0) return;
  const targetStep = Math.max(0.021 * E.LREF, Math.min(0.021 * L, 0.034 * E.LREF));
  const first = g.P[0], last = g.P[g.P.length - 1];
  const closed = L > 2 * targetStep && Math.hypot(last[0] - first[0], last[1] - first[1]) < 0.5 * targetStep;
  // 닫힌 길은 좌우 한 쌍씩 배치해 도착할 때 첫 발자국 위에 다시 찍히지 않게 한다.
  const pairs = Math.max(1, Math.round(L / (2 * targetStep)));
  const STEP = closed ? L / (2 * pairs) : targetStep;
  const n = closed ? 2 * pairs - 1 : Math.floor(L / STEP);
  const wave = tf < 0 ? -1 : ease(Math.min(1, tf / 1.1)) * L;
  stroke(ctx, g, 0, d, 1 * s * E.ws, rgba(CUR.core, 0.12 + (tf >= 0 ? 0.1 * Math.min(1, tf) : 0)));
  for (let i = 0; i <= n; i++) {
    const sd = i * STEP; if (sd > d + 1e-6) break;
    const age = t - sd / L * DRAW, flash = Math.max(0, 1 - age / 0.45), w = wave >= 0 ? Math.max(0, 1 - Math.abs(wave - sd) / (0.06 * E.LREF)) : 0;
    const b = Math.min(1, 0.55 + 0.45 * flash + 0.5 * w + (tf >= 0 ? 0.18 * Math.min(1, tf / 1.1) : 0));
    const o = at(g, sd), tn = tan(g, sd), side = i % 2 ? 1 : -1, x = o[0] - tn[1] * side * 3 * s, y = o[1] + tn[0] * side * 3 * s, ang = Math.atan2(tn[1], tn[0]);
    const r = (6.5 + 8 * Math.max(flash, w)) * s;
    radialFill(ctx, x, y, r, [[0, rgba(CUR.glow, 0.7 * b)], [1, rgba(CUR.glow, 0)]]);
    ctx.beginPath(); ctx.ellipse(x, y, 2.8 * s, 1.6 * s, ang, 0, Math.PI * 2); ctx.fillStyle = rgba(CUR.core, b); ctx.fill();
  }
}

/* 구간 점등 B: 활주로 불빛. 머리가 지나간 등이 차례로 켜지고, km를 넘으면 그 구간에 빛이 한 번 달림 */
export function segmentsB(ctx: any, g: Geo, p: number, tf: number, s: number, E: CandidateEnv) {
  'worklet';
  const L = g.L, d = p * L, t = p * E.DRAW + Math.max(0, tf), GAP = 0.017 * E.LREF, n = Math.floor(L / GAP), CUR = E.CUR, DRAW = E.DRAW, BOUNDS = E.BOUNDS;
  stroke(ctx, g, 0, L, 1 * s * E.ws, 'rgba(255,255,255,.08)');
  const runs: number[][] = []; let prev = 0;
  BOUNDS.forEach(b => { if (p + 1e-6 >= b) runs.push([prev, b, t - b * DRAW]); prev = b; });
  if (tf >= 0) runs.push([0, 1, tf - 0.15, 1.1]);
  for (let i = 0; i <= n; i++) {
    const ld = i * GAP, u = ld / L, on = ld <= d + 1e-6;
    let boost = 0;
    runs.forEach(([a, b, age, dur0]) => { const dur = dur0 || 0.45; if (u < a - 1e-6 || u > b + 1e-6 || age < 0 || age > dur + 0.25) return; const pos = a + (b - a) * (age / dur); boost = Math.max(boost, Math.max(0, 1 - Math.abs(u - pos) / ((b - a) * 0.12 + 0.01))); });
    const o = at(g, ld);
    if (!on) { dot(ctx, o[0], o[1], 1.2 * s, 'rgba(255,255,255,.18)'); continue; }
    radialFill(ctx, o[0], o[1], (5 + 9 * boost) * s, [[0, rgba(CUR.glow, 0.35 + 0.55 * boost)], [1, rgba(CUR.glow, 0)]]);
    dot(ctx, o[0], o[1], (1.6 + 1.2 * boost) * s, rgba(CUR.core, 0.8 + 0.2 * boost));
  }
  BOUNDS.forEach((b, j) => {
    if (p + 1e-6 < b) return; const m = at(g, b * L), last = j === BOUNDS.length - 1, age = t - b * DRAW;
    ctx.beginPath(); ctx.arc(m[0], m[1], (last ? 6.5 : 5) * s, 0, Math.PI * 2); ctx.strokeStyle = rgba(CUR.glow, 0.9); ctx.lineWidth = 1.4 * s; ctx.stroke();
    if (!last) kmLabel(ctx, m, j, age, s, E, 0.6);
  });
  if (tf < 0) { const h = at(g, d); dot(ctx, h[0], h[1], 2.6 * s, '#FFFFFF'); }
}

/* 구간 점등 C-1(이음 마디), C-2(번갈아 밝기): 네온관을 잇고, km를 넘으면 그 구간이 한 번 깜빡이며 켜짐 */
function segmentsCvar(ctx: any, g: Geo, p: number, tf: number, s: number, E: CandidateEnv, o: { joint?: boolean; alt?: boolean }) {
  'worklet';
  const L = g.L, d = p * L, t = p * E.DRAW + Math.max(0, tf), LAST = E.BOUNDS.length - 1, CUR = E.CUR, DRAW = E.DRAW, BOUNDS = E.BOUNDS;
  const flick = (a: number) => a < 0 ? 0 : a < 0.1 ? 0.85 : a < 0.22 ? 0.4 : 1;
  const hum = tf >= 0 ? 1 + 0.5 * Math.max(0, 1 - tf / 1) : 1;
  stroke(ctx, g, 0, L, 3.4 * s * E.ws, 'rgba(255,255,255,.07)'); stroke(ctx, g, 0, L, 1.2 * s * E.ws, 'rgba(255,255,255,.12)');
  if (d > 0) stroke(ctx, g, 0, d, 1.2 * s * E.ws, rgba(CUR.core, 0.5));
  const inner = CUR.core.map(v => v * 0.4 + 255 * 0.6);
  let prev = 0;
  BOUNDS.forEach((b, j) => {
    const d0 = prev * L, d1 = b * L;
    if (p + 1e-6 >= b) {
      const age = t - b * DRAW, dim = o.alt && j % 2 ? 0.5 : 1, k = flick(age) * hum * dim;
      glow(ctx, g, d0, d1, 2.4 * s, 1.1 * k, E);
      stroke(ctx, g, d0, d1, (o.alt && j % 2 ? 2.6 : 3) * s * E.ws, rgba(CUR.line, Math.min(1, 0.95 * k)));
      stroke(ctx, g, d0, d1, 1.1 * s * E.ws, rgba(inner, Math.min(1, k * (o.alt && j % 2 ? 1.2 : 1))));
      if (j < LAST && !o.joint) kmLabel(ctx, at(g, b * L), j, age, s, E);
    }
    prev = b;
  });
  if (o.joint) BOUNDS.slice(0, -1).forEach((b, j) => {
    const m = at(g, b * L), age = t - b * DRAW;
    if (p + 1e-6 < b) { dot(ctx, m[0], m[1], 2.3 * s, 'rgba(255,255,255,.22)'); return; }
    const fl = age < 0.35 ? 1 + 1.1 * Math.sin(Math.PI * age / 0.35) : 1;
    radialFill(ctx, m[0], m[1], 7.5 * s * fl, [[0, rgba(CUR.glow, 0.65)], [1, rgba(CUR.glow, 0)]]);
    dot(ctx, m[0], m[1], 2.5 * s * Math.min(fl, 1.4), rgba(inner, 1));
    kmLabel(ctx, m, j, age, s, E);
  });
  if (tf < 0) softHead(ctx, g, d, s, 1.2 * s, E);
}
export function segmentsC1(ctx: any, g: Geo, p: number, tf: number, s: number, E: CandidateEnv) {
  'worklet';
  segmentsCvar(ctx, g, p, tf, s, E, { joint: true });
}
export function segmentsC2(ctx: any, g: Geo, p: number, tf: number, s: number, E: CandidateEnv) {
  'worklet';
  segmentsCvar(ctx, g, p, tf, s, E, { alt: true });
}

/* 메추리(11/26 다시 그림): 앱 러닝 탭 아이콘의 머리 깃, 동그란 머리, 속도선을 살려 동글동글하게 그림. 24 단위 상자에서 오른쪽을 보고, 발끝이 (12, 23) */
const QTAIL = 'M5 13.2Q1.6 11 2.3 8.1Q4.8 10.2 7 11.2Z';
function heart(ctx: any, x: number, y: number, r: number, color: string) {
  'worklet';
  if (r <= 0) return;
  ctx.beginPath(); ctx.moveTo(x, y + r * 0.9); ctx.bezierCurveTo(x - r * 1.4, y - r * 0.1, x - r * 0.7, y - r * 1.1, x, y - r * 0.45); ctx.bezierCurveTo(x + r * 0.7, y - r * 1.1, x + r * 1.4, y - r * 0.1, x, y + r * 0.9);
  ctx.fillStyle = color; ctx.fill();
}
function svgPath(ctx: any, d: string) {
  'worklet';
  // 앱의 ctx는 pathFromSVG를 주고, 브라우저 캔버스는 Path2D를 쓴다.
  return ctx.pathFromSVG ? ctx.pathFromSVG(d) : new (globalThis as any).Path2D(d);
}
function quail(ctx: any, x: number, y: number, size: number, dir: number, phase: number, o: any, hop: number, E: CandidateEnv) {
  'worklet';
  const CUR = E.CUR, PINK = E.PAL[3], ORANGE = E.PAL[0];
  const q = size / 24, run = o.run, st = Math.sin(phase);
  const sy = 1 + (run ? 0.05 * Math.cos(phase * 2) : 0) + 0.12 * (o.stretch || 0) - 0.18 * (o.squash || 0), sx = 1 + (1 - sy) * 0.9;
  const lift = run ? Math.abs(st) * 0.9 * q : 0;
  const OUT = 'rgba(14,16,20,.92)', body = CUR.line, shadeC = CUR.line.map(v => v * 0.8), wing = CUR.line.map(v => v * 0.9), wingLine = CUR.line.map(v => v * 0.66);
  const tail = svgPath(ctx, QTAIL);
  ctx.save(); ctx.translate(x, y - hop - lift); ctx.scale(dir * q * sx, q * sy); ctx.translate(-12, -23);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (run) {
    const k = ((phase / Math.PI) % 1 + 1) % 1;
    [0, 0.5].forEach(off => { const kk = (k + off) % 1; ctx.beginPath(); ctx.arc(6 - kk * 6, 22.2 - kk * 1.5, 0.9 + kk * 1.6, 0, Math.PI * 2); ctx.fillStyle = `rgba(255,255,255,${(0.32 * (1 - kk)).toFixed(4)})`; ctx.fill(); });
    ctx.strokeStyle = rgba(CUR.core, 0.75); ctx.lineWidth = 1.1; ctx.beginPath(); ctx.moveTo(-2.5, 11.5); ctx.lineTo(0.8, 11.5); ctx.moveTo(-3.6, 14.6); ctx.lineTo(-0.2, 14.6); ctx.stroke();
  }
  const legA = run ? 0.65 * st : 0;
  [[10.6, legA], [13.6, -legA]].forEach(([hx, a]) => { ctx.save(); ctx.translate(hx, 20); ctx.rotate(a); ctx.strokeStyle = rgba(ORANGE, 1); ctx.lineWidth = 1.3; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 3); ctx.lineTo(1.4, 3); ctx.stroke(); ctx.restore(); });
  const shapes = () => { ctx.beginPath(); ctx.ellipse(11.5, 15.2, 8, 6.4, 0, 0, Math.PI * 2); ctx.moveTo(21.8, 8.8); ctx.arc(16.6, 8.8, 5.2, 0, Math.PI * 2); };
  ctx.strokeStyle = OUT; ctx.lineWidth = 2.6; shapes(); ctx.stroke(); ctx.stroke(tail);
  ctx.save(); ctx.shadowColor = rgba(CUR.glow, 0.55); ctx.shadowBlur = size * 0.22; ctx.fillStyle = rgba(body, 1); ctx.fill(tail); shapes(); ctx.fill(); ctx.restore();
  ctx.beginPath(); ctx.ellipse(12.8, 17.4, 5.2, 3.2, 0, 0, Math.PI * 2); ctx.fillStyle = rgba(CUR.core, 0.8); ctx.fill();
  [[7.8, 12.6], [10.4, 11.2], [6.8, 15.4]].forEach(([a, b]) => { ctx.beginPath(); ctx.arc(a, b, 0.6, 0, Math.PI * 2); ctx.fillStyle = rgba(shadeC, 1); ctx.fill(); });
  ctx.save(); ctx.translate(11.6, 13.4); ctx.rotate(o.cheer ? -1 + 0.15 * Math.sin(phase * 1.5) : run ? 0.28 * Math.sin(phase * 2) : 0);
  ctx.beginPath(); ctx.moveTo(1.6, -0.6); ctx.quadraticCurveTo(-1.6, -2.2, -5.4, 1.2); ctx.quadraticCurveTo(-3.6, 1.6, -4.6, 2.8); ctx.quadraticCurveTo(-0.8, 4.2, 1.6, -0.6); ctx.closePath();
  ctx.fillStyle = rgba(wing, 1); ctx.fill(); ctx.strokeStyle = rgba(wingLine, 0.9); ctx.lineWidth = 0.8; ctx.stroke(); ctx.restore();
  ctx.strokeStyle = OUT; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(15.9, 3.8); ctx.quadraticCurveTo(15.6, 1.2, 17.7, 0.9); ctx.stroke();
  ctx.beginPath(); ctx.arc(18.1, 1.1, 1, 0, Math.PI * 2); ctx.fillStyle = OUT; ctx.fill();
  if (o.happy) { ctx.beginPath(); ctx.moveTo(17.1, 8.6); ctx.quadraticCurveTo(18.2, 6.9, 19.3, 8.6); ctx.strokeStyle = OUT; ctx.lineWidth = 1; ctx.stroke(); }
  else { ctx.beginPath(); ctx.arc(18.3, 8.2, 1.2, 0, Math.PI * 2); ctx.fillStyle = OUT; ctx.fill(); ctx.beginPath(); ctx.arc(18.7, 7.75, 0.45, 0, Math.PI * 2); ctx.fillStyle = '#FFFFFF'; ctx.fill(); }
  ctx.beginPath(); ctx.ellipse(17.3, 11, 1.4, 0.85, 0, 0, Math.PI * 2); ctx.fillStyle = rgba(PINK, 0.8); ctx.fill();
  ctx.beginPath(); ctx.moveTo(21.5, 8.5); ctx.lineTo(23.5, 9.5); ctx.lineTo(21.5, 10.5); ctx.closePath(); ctx.fillStyle = rgba(ORANGE, 1); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 0.8; ctx.stroke();
  ctx.restore();
}

/* 구간 점등 B 메추리 버전: 메추리가 달리며 등을 켜고, km를 넘으면 폴짝 뛰며 그 구간 등이 함께 밝아짐 */
export function segmentsQ(ctx: any, g: Geo, p: number, tf: number, s: number, E: CandidateEnv) {
  'worklet';
  const L = g.L, d = p * L, t = p * E.DRAW + Math.max(0, tf), GAP = 0.017 * E.LREF, n = Math.floor(L / GAP), LAST = E.BOUNDS.length - 1, CUR = E.CUR, DRAW = E.DRAW, BOUNDS = E.BOUNDS;
  stroke(ctx, g, 0, L, 1 * s * E.ws, 'rgba(255,255,255,.08)');
  const boostAt = (u: number) => { let k = 0, prev = 0; BOUNDS.forEach(b => { if (p + 1e-6 >= b && u >= prev - 1e-6 && u <= b + 1e-6) { const age = t - b * DRAW; if (age >= 0) k = Math.max(k, 1 - Math.min(1, age / 0.6)); } prev = b; }); return tf >= 0 ? Math.max(k, 0.7 * Math.max(0, 1 - tf / 1)) : k; };
  for (let i = 0; i <= n; i++) {
    const ld = i * GAP, o = at(g, ld);
    if (ld > d + 1e-6) { dot(ctx, o[0], o[1], 1.2 * s, 'rgba(255,255,255,.18)'); continue; }
    const boost = boostAt(ld / L);
    radialFill(ctx, o[0], o[1], (5 + 2.5 * boost) * s, [[0, rgba(CUR.glow, 0.35 + 0.3 * boost)], [1, rgba(CUR.glow, 0)]]);
    dot(ctx, o[0], o[1], (1.6 + 0.8 * boost) * s, rgba(CUR.core, 0.8 + 0.2 * boost));
  }
  BOUNDS.forEach((b, j) => { if (p + 1e-6 < b || j === LAST) return; const m = at(g, b * L); dot(ctx, m[0], m[1], 2.6 * s, rgba(CUR.core, 1)); kmLabel(ctx, m, j, t - b * DRAW, s, E); });
  const HOP = 0.38, LAND = 0.14;
  let hop = 0, stretch = 0, squash = 0, pop: { j: number; k: number } | null = null;
  const doHop = (a: number) => { if (a < 0) return; if (a < HOP) { hop = Math.max(hop, Math.sin(Math.PI * a / HOP)); if (a < HOP * 0.5) stretch = Math.max(stretch, Math.sin(Math.PI * a / (HOP * 0.5))); } else if (a < HOP + LAND) squash = Math.max(squash, Math.sin(Math.PI * (a - HOP) / LAND)); };
  BOUNDS.forEach((b, j) => { if (j < LAST) { const a = t - b * DRAW; doHop(a); if (a >= 0 && a < 0.7) pop = { j, k: a / 0.7 }; } });
  if (tf >= 0) { doHop(tf); doHop(tf - 0.55); }
  const happy = tf >= 1.1, size = 42 * s;
  const h = at(g, d), a0 = at(g, d - 0.02 * E.LREF), a1 = at(g, Math.min(L, d + 0.02 * E.LREF)), dir = (a1[0] - a0[0]) >= 0 ? 1 : -1;
  quail(ctx, h[0], h[1], size, dir, t * Math.PI * 2 * 2.6, { run: tf < 0 && hop === 0, happy, cheer: happy, stretch, squash }, hop * 9 * s, E);
  const popNow = pop as { j: number; k: number } | null;
  if (popNow) { const k = popNow.k; STAR(ctx, h[0] + dir * 2 * s, h[1] - size * 1.02 - 8 * s * ease(k), (3 + 2.5 * Math.sin(Math.PI * Math.min(1, k * 1.5))) * s, rgba(E.PAL[popNow.j % 5], 1 - k)); }
  if (happy) { const k = Math.min(1, (tf - 1.1) / 0.3), bob = Math.sin((tf - 1.1) * 5) * 1.5 * s; heart(ctx, h[0] + dir * s, h[1] - size * 1.08 - 4 * s + bob, 4.2 * s * ease(k), rgba(E.PAL[3], 0.95)); }
}

/* retro web A: 반짝이 커서. 머리는 옛날 화살표 커서, 지나간 자리에 팔레트 파스텔 반짝이가 떨어지며 깜빡임 */
const ARROW = ['X', 'XX', 'X.X', 'X..X', 'X...X', 'X....X', 'X.....X', 'X......X', 'X.......X', 'X........X', 'X.....XXXXX', 'X..X..X', 'X.X X..X', 'XX  X..X', 'X    X..X', '     X..X', '      XX'];
export function retroA(ctx: any, g: Geo, p: number, tf: number, s: number, E: CandidateEnv) {
  'worklet';
  const L = g.L, d = p * L, t = p * E.DRAW + Math.max(0, tf), PAST = E.PAL, CUR = E.CUR, DRAW = E.DRAW;
  glow(ctx, g, 0, d, 1.2 * s, 0.35, E); stroke(ctx, g, 0, d, 1.6 * s * E.ws, rgba(CUR.core, 0.9));
  const RATE = 22, LIFE = 1.6;
  for (let i = Math.max(0, Math.floor((t - LIFE) * RATE)); i <= Math.floor(Math.min(t, DRAW) * RATE); i++) {
    const ts = i / RATE, age = t - ts; if (age < 0 || age > LIFE) continue;
    const o = at(g, ts / DRAW * L), k = age / LIFE, tw = 0.55 + 0.45 * Math.sin(age * 13 + i * 2.1);
    const x = o[0] + (rnd(i) - 0.5) * 16 * s + (rnd(i + 0.3) - 0.5) * 12 * s * k, y = o[1] + (rnd(i + 0.7) - 0.5) * 10 * s + 20 * s * k * k;
    STAR(ctx, x, y, (3.4 + 3.2 * rnd(i + 0.9)) * s * (1 - 0.45 * k), rgba(PAST[i % 5], (1 - k) * tw));
  }
  if (tf >= 0) {
    const e = at(g, L);
    for (let i = 0; i < 26; i++) { const k = tf / 1.3; if (k > 1) break; const a = rnd(500 + i) * Math.PI * 2, r = (18 + 30 * rnd(600 + i)) * s * ease(k); STAR(ctx, e[0] + Math.cos(a) * r, e[1] + Math.sin(a) * r + 10 * s * k * k, (3.6 + 3 * rnd(700 + i)) * s * (1 - 0.6 * k), rgba(PAST[i % 5], 1 - k)); }
    for (let j = 0; j < 9; j++) { const o = at(g, (j + 0.5) / 9 * L), on = Math.min(1, Math.max(0, (tf - 0.3 - j * 0.06) / 0.3)), tw = 0.45 + 0.55 * Math.abs(Math.sin(tf * 2.4 + j * 1.7)); if (on > 0) STAR(ctx, o[0] + (rnd(800 + j) - 0.5) * 10 * s, o[1] + (rnd(900 + j) - 0.5) * 10 * s, (3.2 + 2.4 * tw) * s, rgba(PAST[j % 5], on * tw)); }
  }
  const h = at(g, d), px = 1.15 * s;
  bitmap(ctx, ARROW, h[0] - px * 0.5, h[1] - px * 0.5, px, { X: '#0B0D10', '.': '#FFFFFF' });
}

/* retro web B: 픽셀 선. 경로를 큰 픽셀 칸에 맞춰 그리고, 빛 번짐은 순서 디더링(Bayer 4x4) 점무늬로 그림 */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const HEART = ['.XX.XX.', 'XXXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..', '...X...'];
/** 시안의 pixelMap. 경로를 따라 칸을 모으고 둘레 반지름 3칸에 빛 칸을 둔다. 경로가 바뀔 때만 계산한다(JS 스레드). */
export function pixelMap(g: Geo, cell: number): PixelCells {
  const cells = new Map<string, { i: number; j: number; a: number; r: number }>(), line: { i: number; j: number; a: number; r: number }[] = [], R = 3;
  for (let x = 0; x <= g.L; x += cell * 0.5) { const o = at(g, x), i = Math.floor(o[0] / cell), j = Math.floor(o[1] / cell), key = i + ',' + j; if (!cells.has(key)) { const c = { i, j, a: x, r: 0 }; cells.set(key, c); line.push(c); } }
  line.forEach(c => { for (let di = -R; di <= R; di++) for (let dj = -R; dj <= R; dj++) { const r = Math.hypot(di, dj); if (!r || r > R + 0.01) continue; const key = (c.i + di) + ',' + (c.j + dj), e = cells.get(key); if (!e) cells.set(key, { i: c.i + di, j: c.j + dj, a: c.a, r }); else if (e.r > 0 && (r < e.r || (r === e.r && c.a < e.a))) { e.r = r; e.a = c.a; } } });
  return { cell, list: [...cells.values()].sort((x, y) => x.a - y.a) };
}
export function pixelCell(s: number) {
  return Math.max(2, Math.round(3.2 * s));
}
export function retroB(ctx: any, g: Geo, p: number, tf: number, s: number, E: CandidateEnv) {
  'worklet';
  const L = g.L, d = p * L, t = p * E.DRAW + Math.max(0, tf), CUR = E.CUR, BOUNDS = E.BOUNDS;
  const m = E.px;
  if (!m) return;
  const cell = m.cell;
  const blink = tf >= 0 && tf < 0.8 && Math.floor(tf / 0.2) % 2 === 1 ? 0.55 : 1;
  for (const c of m.list) {
    if (c.a > d) break;
    if (c.r === 0) { ctx.fillStyle = rgba(CUR.core, blink); ctx.fillRect(c.i * cell, c.j * cell, cell, cell); continue; }
    const inten = (1 - c.r / 3.3) * (tf >= 0 ? 1 : 0.85), th = (BAYER[(c.j & 3) * 4 + (c.i & 3)] + 0.5) / 16;
    if (inten > th) { ctx.fillStyle = rgba(CUR.glow, (0.3 + 0.45 * inten) * blink); ctx.fillRect(c.i * cell, c.j * cell, cell, cell); }
  }
  BOUNDS.slice(0, -1).forEach((b, n) => { if (b * L > d) return; const o = at(g, b * L), i = Math.floor(o[0] / cell), j = Math.floor(o[1] / cell), col = rgba(E.PAL[n % 5], 1); [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2]].forEach(([a, c]) => { ctx.fillStyle = col; ctx.fillRect((i + a) * cell, (j + c) * cell, cell, cell); }); });
  if (tf < 0) { if (Math.floor(t * 4) % 2 === 0) { const h = at(g, d), i = Math.floor(h[0] / cell), j = Math.floor(h[1] / cell); ctx.fillStyle = '#FFFFFF'; ctx.fillRect(i * cell, (j - 1) * cell, cell * 2, cell * 3); } }
  else { const e = at(g, L), i = Math.floor(e[0] / cell), j = Math.floor(e[1] / cell), k = Math.min(1, tf / 0.3); if (k > 0.5) bitmap(ctx, HEART, (i - 3) * cell, (j - 9) * cell, cell, { X: rgba(E.PAL[3], 1) }); }
}

/* 새 프리셋 후보 속도 굵기(11/26): 머리와 동그라미 없이 선 하나로 그리고, 굵기만 달린 속도를 따름(천천히 달린 곳이 굵음).
   굵기가 변하는 띠를 다각형으로 채워서 반투명 빛이 겹쳐 진해지지 않게 함 */
function paceAt(E: CandidateEnv, u: number) {
  'worklet';
  const n = E.pace.length - 1;
  if (n < 1) return 0.5;
  const x = Math.max(0, Math.min(1, u)) * n, i = Math.min(n - 1, Math.floor(x)), f = x - i;
  return E.pace[i] + (E.pace[i + 1] - E.pace[i]) * f;
}
function ribbon(ctx: any, g: Geo, d0: number, d1: number, wAt: (x: number) => number, color: string) {
  'worklet';
  if (d1 - d0 < 0.5) return;
  const step = Math.max(1, g.L / 320), left: number[][] = [], right: number[][] = [];
  for (let x = d0; ; x += step) { const xx = Math.min(x, d1), o = at(g, xx), tn = tan(g, xx), w = wAt(xx) / 2; left.push([o[0] - tn[1] * w, o[1] + tn[0] * w]); right.push([o[0] + tn[1] * w, o[1] - tn[0] * w]); if (xx >= d1) break; }
  const cap = (x: number, back: boolean) => { const o = at(g, x), tn = tan(g, x), w = wAt(x) / 2, pts: number[][] = []; for (let i = 1; i < 8; i++) { const th = Math.PI * i / 8, nx = back ? tn[1] : -tn[1], ny = back ? -tn[0] : tn[0], f = back ? -1 : 1; pts.push([o[0] + w * (nx * Math.cos(th) + f * tn[0] * Math.sin(th)), o[1] + w * (ny * Math.cos(th) + f * tn[1] * Math.sin(th))]); } return pts; };
  ctx.beginPath(); ctx.moveTo(left[0][0], left[0][1]);
  left.forEach(q => ctx.lineTo(q[0], q[1])); cap(d1, false).forEach(q => ctx.lineTo(q[0], q[1]));
  for (let i = right.length - 1; i >= 0; i--) ctx.lineTo(right[i][0], right[i][1]); cap(d0, true).forEach(q => ctx.lineTo(q[0], q[1]));
  ctx.closePath(); ctx.fillStyle = color; ctx.fill();
}
export function basicPace(ctx: any, g: Geo, p: number, tf: number, s: number, E: CandidateEnv) {
  'worklet';
  const d = p * g.L, w = (x: number) => (1.1 + 6 * Math.pow(Math.max(0, paceAt(E, x / g.L)), 1.5)) * s * E.ws;
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ribbon(ctx, g, 0, d, x => w(x) + 5.6 * s * E.ws, rgba(E.CUR.glow, 0.1)); ctx.restore();
  ribbon(ctx, g, 0, d, w, rgba(E.CUR.line, 1));
}
