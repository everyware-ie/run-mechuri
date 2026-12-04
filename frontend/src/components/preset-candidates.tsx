// 새 프리셋 후보의 미리보기(탐색용, 2026-12-02). 그리기 코드는 src/lib/candidate-drawing.ts(시안 함수를 그대로 옮긴 것)에 있고,
// 여기서는 그 코드가 쓰는 브라우저 캔버스 함수들(beginPath, arc, fill, fillText 등)을 Skia 위에 같은 이름으로 맞춘다.
// 매 프레임 UI 스레드에서 그림을 기록해(PictureRecorder) 그린다.
// 합성: 빛 번짐(그러데이션)은 가산 합성, 선과 점은 시안이 가산이어도 보통 합성으로 그린다(밝은 배경에서도 보이게, 불빛 러너와 같다).
import { BlendMode, PaintStyle, Picture, Skia, StrokeCap, StrokeJoin, TileMode, type SkCanvas, type SkTypeface } from '@shopify/react-native-skia';
import { memo, useEffect, useMemo, useState } from 'react';
import { useDerivedValue, type SharedValue } from 'react-native-reanimated';

import {
  basicPace, beaconB, beaconC, LREF_PX, pixelCell, pixelMap, retroA, retroB, segmentsB, segmentsC1, segmentsC2, segmentsQ,
  type CandidateEnv, type Geo,
} from '@/lib/candidate-drawing';
import { CANDIDATE_PASTELS, type CandidatePreset } from '@/lib/preset-candidates';
import type { CanvasPoint } from '@/lib/route-projection';
import { lightingSegments, segmentLabel, segmentLightColors } from '@/lib/segment-lighting';
import { loadSegmentLabelTypeface, onSegmentLabelTypeface } from '@/hooks/use-segment-label-font';

const S = 4; // 시안 캔버스(270 폭) → 1080 폭

function hexRgb(hex: string) {
  return [1, 3, 5].map(o => parseInt(hex.slice(o, o + 2), 16));
}

/** 브라우저 캔버스의 색 문자열(rgba(), rgb(), #RRGGBB)을 Skia 색으로. */
function parseColor(cache: Record<string, Float32Array>, c: string) {
  'worklet';
  const hit = cache[c];
  if (hit) return hit;
  let out = Float32Array.of(0, 0, 0, 1);
  if (c[0] === '#') {
    const h = c.length === 4 ? c[1] + c[1] + c[2] + c[2] + c[3] + c[3] : c.slice(1, 7);
    out = Float32Array.of(parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255, 1);
  } else {
    const open = c.indexOf('('), parts = c.slice(open + 1, c.length - 1).split(',');
    out = Float32Array.of(Number(parts[0]) / 255, Number(parts[1]) / 255, Number(parts[2]) / 255, parts.length > 3 ? Math.max(0, Math.min(1, Number(parts[3]))) : 1);
  }
  cache[c] = out;
  return out;
}

/** candidate-drawing.ts가 쓰는 브라우저 캔버스 함수들을 Skia 캔버스 위에 맞춘다. 쓰는 것만 있다. */
function makeCanvasContext(canvas: SkCanvas, typeface: SkTypeface | null) {
  'worklet';
  const colors: Record<string, Float32Array> = {};
  const fonts: Record<string, any> = {};
  const stack: any[] = [];
  let path = Skia.Path.Make();
  const solid = Skia.Paint();
  solid.setAntiAlias(true);
  const ctx: any = {
    fillStyle: '#000000', strokeStyle: '#000000', lineWidth: 1, lineCap: 'butt', lineJoin: 'miter',
    globalCompositeOperation: 'source-over', shadowColor: 'rgba(0,0,0,0)', shadowBlur: 0, font: '10px sans-serif', _scale: 1, additive: false,
  };
  const keys = ['fillStyle', 'strokeStyle', 'lineWidth', 'lineCap', 'lineJoin', 'globalCompositeOperation', 'shadowColor', 'shadowBlur', 'font', '_scale'];
  // 그림자(빛 번짐)는 캔버스처럼 화면 픽셀 기준이라 지금 배율로 나눠 Skia 좌표로 바꾼다.
  const shadowFilter = () => {
    if (!(ctx.shadowBlur > 0)) return null;
    const color = parseColor(colors, ctx.shadowColor);
    if (!(color[3] > 0)) return null;
    const sigma = ctx.shadowBlur / 2 / (ctx._scale || 1);
    return Skia.ImageFilter.MakeDropShadow(0, 0, sigma, sigma, color, null);
  };
  const fillPaint = (style: any) => {
    const lighter = ctx.globalCompositeOperation === 'lighter';
    if (typeof style === 'string') {
      const filter = shadowFilter();
      if (!filter) {
        solid.setColor(parseColor(colors, style));
        return solid;
      }
      const p = Skia.Paint();
      p.setAntiAlias(true);
      p.setColor(parseColor(colors, style));
      p.setImageFilter(filter);
      return p;
    }
    const p = Skia.Paint();
    p.setAntiAlias(true);
    const shader = Skia.Shader.MakeRadialGradient(Skia.Point(style.x, style.y), Math.max(0.01, style.r),
      style.stops.map((s: any) => parseColor(colors, s[1])), style.stops.map((s: any) => s[0]), TileMode.Clamp);
    p.setShader(shader);
    if (lighter) p.setBlendMode(BlendMode.Plus);
    return p;
  };
  const strokePaint = () => {
    const p = Skia.Paint();
    p.setAntiAlias(true);
    p.setStyle(PaintStyle.Stroke);
    p.setStrokeWidth(ctx.lineWidth);
    p.setStrokeCap(ctx.lineCap === 'round' ? StrokeCap.Round : ctx.lineCap === 'square' ? StrokeCap.Square : StrokeCap.Butt);
    p.setStrokeJoin(ctx.lineJoin === 'round' ? StrokeJoin.Round : ctx.lineJoin === 'bevel' ? StrokeJoin.Bevel : StrokeJoin.Miter);
    p.setColor(parseColor(colors, ctx.strokeStyle));
    // 선은 보통 합성. additive를 켠 곳(머리 가까이의 짧은 빛)만 시안처럼 가산으로 그린다.
    if (ctx.additive && ctx.globalCompositeOperation === 'lighter') p.setBlendMode(BlendMode.Plus);
    return p;
  };
  ctx.save = () => { stack.push(keys.map(k => ctx[k])); canvas.save(); };
  ctx.restore = () => { const v = stack.pop(); if (v) keys.forEach((k, i) => { ctx[k] = v[i]; }); canvas.restore(); };
  ctx.translate = (x: number, y: number) => canvas.translate(x, y);
  ctx.scale = (x: number, y: number) => { canvas.scale(x, y); ctx._scale *= Math.sqrt(Math.abs(x * y)); };
  ctx.rotate = (rad: number) => canvas.rotate(rad * 180 / Math.PI, 0, 0);
  ctx.beginPath = () => { path = Skia.Path.Make(); };
  ctx.moveTo = (x: number, y: number) => { path.moveTo(x, y); };
  ctx.lineTo = (x: number, y: number) => { path.lineTo(x, y); };
  ctx.quadraticCurveTo = (cx: number, cy: number, x: number, y: number) => { path.quadTo(cx, cy, x, y); };
  ctx.bezierCurveTo = (c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number) => { path.cubicTo(c1x, c1y, c2x, c2y, x, y); };
  ctx.closePath = () => { path.close(); };
  ctx.arc = (x: number, y: number, r: number, a0: number, a1: number) => {
    if (a1 - a0 >= Math.PI * 2 - 1e-6) path.addCircle(x, y, r);
    else path.arcToOval(Skia.XYWHRect(x - r, y - r, r * 2, r * 2), a0 * 180 / Math.PI, (a1 - a0) * 180 / Math.PI, false);
  };
  ctx.ellipse = (x: number, y: number, rx: number, ry: number, rot: number) => {
    if (!rot) { path.addOval(Skia.XYWHRect(x - rx, y - ry, rx * 2, ry * 2)); return; }
    const c = Math.cos(rot), s = Math.sin(rot);
    for (let i = 0; i <= 32; i++) {
      const a = i / 32 * Math.PI * 2, ex = Math.cos(a) * rx, ey = Math.sin(a) * ry, px = x + ex * c - ey * s, py = y + ex * s + ey * c;
      if (i === 0) path.moveTo(px, py); else path.lineTo(px, py);
    }
    path.close();
  };
  ctx.pathFromSVG = (d: string) => Skia.Path.MakeFromSVGString(d);
  ctx.fill = (p?: any) => { canvas.drawPath(p ?? path, fillPaint(ctx.fillStyle)); };
  ctx.stroke = (p?: any) => { canvas.drawPath(p ?? path, strokePaint()); };
  ctx.fillRect = (x: number, y: number, w: number, h: number) => { canvas.drawRect(Skia.XYWHRect(x, y, w, h), fillPaint(ctx.fillStyle)); };
  ctx.createRadialGradient = (_x0: number, _y0: number, _r0: number, x1: number, y1: number, r1: number) => {
    const g: any = { x: x1, y: y1, r: r1, stops: [] };
    g.addColorStop = (o: number, c: string) => { g.stops.push([o, c]); };
    return g;
  };
  // 글꼴을 읽기 전에는 글자를 건너뛴다. Skia.Font(undefined, size)는 오류를 던져 썸네일 전체가 그려지지 않았다(2026-12-04).
  // 글꼴이 오면 미리보기와 썸네일 모두 다시 그린다.
  ctx.fillText = (text: string, x: number, y: number) => {
    if (!typeface) return;
    const m = /([\d.]+)px/.exec(ctx.font), size = m ? Number(m[1]) : 10;
    const key = String(size);
    if (!fonts[key]) fonts[key] = Skia.Font(typeface, size);
    canvas.drawText(text, x, y, fillPaint(ctx.fillStyle), fonts[key]);
  };
  return ctx;
}

const DRAWERS = {
  'spark-particles': beaconB,
  'footprint-glow': beaconC,
  'pace-width': basicPace,
  'sparkle-cursor': retroA,
  'pixel-line': retroB,
  'runway-lights': segmentsB,
  'quail-runner': segmentsQ,
  'neon-joints': segmentsC1,
  'neon-alternate': segmentsC2,
} as const;

function useLabelTypeface() {
  const [face, setFace] = useState<SkTypeface | null>(null);
  useEffect(() => {
    let alive = true;
    loadSegmentLabelTypeface().then(f => { if (alive && f) setFace(f); });
    const off = onSegmentLabelTypeface(f => { if (alive) setFace(f); });
    return () => { alive = false; off(); };
  }, []);
  return face;
}

type CandidateInput = {
  preset: CandidatePreset; projected: CanvasPoint[]; cumulative: number[]; totalDistance: number; drawSeconds: number;
  lineColor: string; widthScale: number; paceCurve: number[]; recordDistanceMeters: number;
};

/** 경로와 그리기 값. 미리보기와 썸네일이 같은 값을 쓴다(영상은 RouteRendererModule.swift candidateEnv가 같은 값을 만든다). */
function useCandidateInput({ preset, projected, cumulative, totalDistance, drawSeconds, lineColor, widthScale, paceCurve,
  recordDistanceMeters }: CandidateInput) {
  const geo = useMemo<Geo>(() => ({ P: projected.map(q => [q.x, q.y]), C: cumulative, L: totalDistance }), [projected, cumulative, totalDistance]);
  const env = useMemo<CandidateEnv>(() => {
    const bounds = lightingSegments(recordDistanceMeters);
    const { glow, core } = segmentLightColors(lineColor);
    return {
      DRAW: drawSeconds,
      BOUNDS: bounds.length ? bounds.map(b => b.endFraction) : [1],
      LABELS: bounds.slice(0, -1).map(b => segmentLabel(b.endMeters)),
      CUR: { line: hexRgb(lineColor), glow: hexRgb(glow), core: hexRgb(core) },
      PAL: CANDIDATE_PASTELS.map(hexRgb),
      ws: widthScale,
      pace: paceCurve,
      px: preset === 'pixel-line' && geo.P.length > 1 ? pixelMap(geo, pixelCell(S)) : null,
      LREF: LREF_PX,
    };
  }, [recordDistanceMeters, lineColor, drawSeconds, widthScale, paceCurve, preset, geo]);
  return { geo, env };
}

export const CandidatePresetLayer = memo(function CandidatePresetLayer({ progress, elapsed, playing, holdSeconds, ...input }: CandidateInput & {
  progress: SharedValue<number>; elapsed: SharedValue<number>; playing: boolean; holdSeconds: number;
}) {
  const typeface = useLabelTypeface();
  const { geo, env } = useCandidateInput(input);
  const { drawSeconds } = input;
  const draw = DRAWERS[input.preset];
  const picture = useDerivedValue(() => {
    const recorder = Skia.PictureRecorder();
    const canvas = recorder.beginRecording(Skia.XYWHRect(-4000, -4000, 9080, 9920));
    if (geo.L > 0 && geo.P.length > 1) {
      const p = progress.value;
      const hold = playing ? Math.max(0, elapsed.value - drawSeconds) : holdSeconds;
      const tf = p >= 1 ? hold : -1;
      draw(makeCanvasContext(canvas, typeface), geo, p, tf, S, env);
    }
    return recorder.finishRecordingAsPicture();
  }, [draw, geo, env, playing, drawSeconds, holdSeconds, typeface]);
  return <Picture picture={picture} />;
});

/**
 * 보관함 썸네일: 저장한 영상의 마지막 프레임과 같은 장면(완주 뒤 holdSeconds초). 움직임이 끝난 후보는 그 뒤 장면이 같다.
 * 한 번만 그려 둔다.
 */
export const CandidatePresetStill = memo(function CandidatePresetStill({ holdSeconds, ...input }: CandidateInput & { holdSeconds: number }) {
  const typeface = useLabelTypeface();
  const { geo, env } = useCandidateInput(input);
  const draw = DRAWERS[input.preset];
  const picture = useMemo(() => {
    const recorder = Skia.PictureRecorder();
    const canvas = recorder.beginRecording(Skia.XYWHRect(-4000, -4000, 9080, 9920));
    if (geo.L > 0 && geo.P.length > 1) draw(makeCanvasContext(canvas, typeface), geo, 1, holdSeconds, S, env);
    return recorder.finishRecordingAsPicture();
  }, [draw, geo, env, holdSeconds, typeface]);
  return <Picture picture={picture} />;
});
