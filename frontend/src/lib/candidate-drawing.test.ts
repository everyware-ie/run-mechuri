import { basicPace, beaconB, beaconC, pixelCell, pixelMap, retroA, retroB, segmentsB, segmentsC1, segmentsC2, segmentsQ, type CandidateEnv, type Geo } from './candidate-drawing';

// 브라우저 캔버스 함수 이름만 가진 기록용 ctx. 그리기 호출이 오류 없이 끝나는지와 무엇을 그렸는지 본다.
function recorder() {
  const calls: string[] = [];
  const ctx: Record<string, unknown> = {
    fillStyle: '#000', strokeStyle: '#000', lineWidth: 1, lineCap: 'butt', lineJoin: 'miter', globalCompositeOperation: 'source-over',
    shadowColor: '', shadowBlur: 0, font: '',
    pathFromSVG: () => ({}),
    createRadialGradient: () => ({ addColorStop: () => undefined }),
  };
  for (const name of ['save', 'restore', 'translate', 'scale', 'rotate', 'beginPath', 'moveTo', 'lineTo', 'quadraticCurveTo', 'bezierCurveTo',
    'closePath', 'arc', 'ellipse', 'fill', 'stroke', 'fillRect', 'fillText']) {
    ctx[name] = (...args: unknown[]) => { calls.push(name); if (name === 'fillText') calls.push(`text:${args[0]}`); };
  }
  return { ctx, calls };
}

const g: Geo = (() => {
  const P = Array.from({ length: 200 }, (_, i) => [300 + 300 * Math.cos(i / 199 * Math.PI * 2), 900 + 400 * Math.sin(i / 199 * Math.PI * 2)]);
  const C = [0];
  for (let i = 1; i < P.length; i++) C.push(C[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  return { P, C, L: C.at(-1)! };
})();
const env: CandidateEnv = {
  DRAW: 9, BOUNDS: [0.2, 0.4, 0.6, 0.8, 1], LABELS: ['1 km', '2 km', '3 km', '4 km'],
  CUR: { line: [255, 243, 236], glow: [255, 196, 163], core: [255, 243, 236] },
  PAL: [[255, 152, 92], [142, 240, 206], [142, 207, 255], [255, 173, 213], [197, 174, 255]],
  ws: 1, pace: [0.2, 0.8, 0.5], px: pixelMap(g, pixelCell(4)), LREF: 2016,
};
const DRAWS = { beaconB, beaconC, basicPace, retroA, retroB, segmentsB, segmentsQ, segmentsC1, segmentsC2 };

describe('candidate-drawing', () => {
  it.each(Object.entries(DRAWS))('%s는 그리는 중과 완주 뒤 모두 오류 없이 그린다', (_name, draw) => {
    for (const [p, tf] of [[0, -1], [0.01, -1], [0.3, -1], [0.65, -1], [1, 0], [1, 0.3], [1, 1.5], [1, 3]]) {
      const { ctx, calls } = recorder();
      draw(ctx, g, p, tf, 4, env);
      if (p >= 0.3) expect(calls.length).toBeGreaterThan(0);
    }
  });

  it('닫힌 경로의 마지막 발자국은 처음 발자국과 한 걸음 떨어진다', () => {
    const { ctx } = recorder();
    const prints: number[][] = [];
    ctx.ellipse = (x: number, y: number) => prints.push([x, y]);
    beaconC(ctx, g, 1, 1, 1, env);

    const distance = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const seam = distance(prints[0], prints[prints.length - 1]);
    const stride = distance(prints[0], prints[1]);
    expect(prints.length % 2).toBe(0);
    expect(seam / stride).toBeCloseTo(1, 1);
  });

  it('열린 경로는 도착점에 맞춰 발자국 수를 줄이지 않는다', () => {
    const { ctx } = recorder();
    const prints: number[] = [];
    ctx.ellipse = (x: number) => prints.push(x);
    beaconC(ctx, { P: [[0, 0], [100, 0]], C: [0, 100], L: 100 }, 1, 1, 1, env);
    expect(prints).toHaveLength(3);
    expect(prints[0]).toBe(0);
    expect(prints[2]).toBeCloseTo(2 * 0.021 * env.LREF);
  });

  it('구간 점등 후보는 지난 경계에 앱의 거리 글자를 붙인다', () => {
    for (const draw of [segmentsB, segmentsQ, segmentsC1, segmentsC2]) {
      const { ctx, calls } = recorder();
      draw(ctx, g, 0.5, -1, 4, env);
      expect(calls).toContain('text:1 km');
      expect(calls).toContain('text:2 km');
      expect(calls).not.toContain('text:3 km');
    }
  });

  it('픽셀 선은 경로를 지나는 칸과 둘레의 빛 칸을 경로 순서로 모은다', () => {
    const px = pixelMap(g, pixelCell(4));
    expect(px.cell).toBe(13);
    expect(px.list.some(c => c.r === 0)).toBe(true);
    expect(px.list.every((c, i) => i === 0 || px.list[i - 1].a <= c.a)).toBe(true);
  });
});
