import { HandDrawingLayer } from './hand-drawing-layer';
import { CandidatePresetStill } from './preset-candidates';
import { CANDIDATE_DRAW_SECONDS, CANDIDATE_LAST_FRAME_HOLD_SECONDS, isCandidatePreset } from '@/lib/preset-candidates';
import { EMPTY_HAND_DRAWING, handDrawingBounds, type HandStroke } from '@/lib/hand-drawing';
import { SegmentGlowMarker } from './segment-glow-marker';
import { lightingDistanceMeters, lightingSegments, SEGMENT_LIGHT, segmentLabel, segmentLightColors, segmentMarkerSize } from '@/lib/segment-lighting';
import { runnerLightColors, resolveRouteStyle, type RouteStyle } from '@/lib/editor-style';
import { glowLayers, LIGHT_RUNNER, withAlpha } from '@/lib/light-runner';
import { Blur, Canvas, Circle, Fill, Group, Image as SkiaImage, ImageShader, Path, Shadow, Skia, Text as SkiaText, useImage } from '@shopify/react-native-skia';
import { useSegmentLabelFont } from '@/hooks/use-segment-label-font';
import { memo, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Defs, FeGaussianBlur, FeMerge, FeMergeNode, Filter, Svg } from 'react-native-svg';

import { CANVAS_HEIGHT, CANVAS_WIDTH, cumulativeCanvasDistances, pointAtDistance, projectPoints, toSvgPath, type Point } from '@/lib/route-projection';
import { applySmoothing, type SmoothOptions } from '@/lib/route-smoothing';
import { computeThumbnailFrame } from '@/lib/thumbnail-framing';
import { DEFAULT_BACKGROUNDS, defaultBackgroundForPath } from '@/constants/default-backgrounds';

import type { RunRecord } from '../../modules/health-kit-bridge/src/HealthKitBridge.types';
import { computeStampBounds, IDENTITY_SMOOTH, IDENTITY_STAMP, StampLayer, type RoutePreset, type RouteTransform, type StampConfig } from './route-preview';

// FRD: docs/specs/frd/home-and-library.md §2-1 "썸네일: 결과물의 한 장면"
//
// 애니메이션 없이 완성된 경로를 표시한다. 구간 점등은 완료한 경계 점도 남긴다.

const GLOW = '#FF5A2B';

type Props = {
  points: Point[];
  preset?: RoutePreset;
  transform: RouteTransform;
  routeStyle?: RouteStyle;
  handDrawing?: HandStroke[];
  size: number; // 너비. 높이를 생략하면 정사각형이다.
  height?: number;
  smoothOptions?: SmoothOptions;
  run?: RunRecord;
  stampConfig?: StampConfig;
  /** 홈 목록에서는 경로와 각인을 모두 담고 저장된 배경도 함께 표시한다. */
  framing?: 'center' | 'content';
  backgroundImagePath?: string;
};

export const RouteThumbnail = memo(function RouteThumbnail({
  points,
  preset = 'default-drawing',
  transform,
  routeStyle,
  handDrawing = EMPTY_HAND_DRAWING,
  size,
  height = size,
  smoothOptions = IDENTITY_SMOOTH,
  run,
  stampConfig = IDENTITY_STAMP,
  framing = 'center',
  backgroundImagePath,
}: Props) {
  const lineStyle = resolveRouteStyle(routeStyle);
  const light = runnerLightColors(lineStyle.color);
  const markerSize = segmentMarkerSize(lineStyle.widthScale);
  const segmentColors = segmentLightColors(lineStyle.color);
  // 구간 점등만 km 글자 글꼴을 쓴다. 글꼴 파일은 앱 전체에서 한 번만 읽어 썸네일끼리 나눠 쓴다.
  const labelFont = useSegmentLabelFont(preset === 'segment-lighting');
  const rawProjected = useMemo(() => projectPoints(points), [points]);
  const projected = useMemo(() => applySmoothing(rawProjected, smoothOptions), [rawProjected, smoothOptions]);
  const markers = useMemo(() => {
    if (preset !== 'segment-lighting' || projected.length < 2) return [];
    const cumulative = cumulativeCanvasDistances(projected);
    const canvasLength = cumulative.at(-1) ?? 0;
    const bounds = lightingSegments(lightingDistanceMeters(run?.distanceMeters, points));
    return bounds.map((bound, index) => ({
      point: pointAtDistance(bound.endFraction * canvasLength, projected, cumulative),
      label: index === bounds.length - 1 ? null : segmentLabel(bound.endMeters),
    }));
  }, [preset, projected, run?.distanceMeters, points]);
  const path = useMemo(
    () => Skia.Path.MakeFromSVGString(toSvgPath(projected)) ?? Skia.Path.Make(),
    [projected]
  );
  // 불꽃, 발자국, 메추리 효과: 저장한 영상의 마지막 프레임과 같은 장면을 그린다.
  const candidate = useMemo(() => {
    if (!isCandidatePreset(preset) || projected.length < 2) return null;
    const cumulative = cumulativeCanvasDistances(projected);
    return {
      preset, cumulative, totalDistance: cumulative.at(-1) ?? 0,
      recordDistanceMeters: lightingDistanceMeters(run?.distanceMeters, points),
    };
  }, [preset, projected, run, points]);
  const frame = useMemo(() => {
    const square = framing === 'content'
    ? computeThumbnailFrame(projected, transform, run ? computeStampBounds(run, stampConfig, true) : null, handDrawingBounds(handDrawing))
    : { x: 0, y: (CANVAS_HEIGHT - CANVAS_WIDTH) / 2, width: CANVAS_WIDTH, height: CANVAS_WIDTH };
    // 상세의 세로 미리보기는 정사각형 구도를 자르지 않고 위아래를 더 보여준다.
    const frameHeight = square.width * height / Math.max(1, size);
    return { ...square, y: square.y - (frameHeight - square.height) / 2, height: frameHeight };
  }, [framing, projected, transform, run, stampConfig, handDrawing, height, size]);

  const fitScale = size / frame.width;
  const offsetX = -frame.x * fitScale;
  const offsetY = -frame.y * fitScale;

  const groupTransform = [
    { translateX: offsetX },
    { translateY: offsetY },
    { scale: fitScale },
    { translateX: CANVAS_WIDTH / 2 + transform.x },
    { translateY: CANVAS_HEIGHT / 2 + transform.y },
    { rotate: (transform.rotationDeg * Math.PI) / 180 },
    { scale: transform.scale },
    { translateX: -CANVAS_WIDTH / 2 },
    { translateY: -CANVAS_HEIGHT / 2 },
  ];

  return (
    <View style={{ width: size, height, overflow: 'hidden' }}>
      {framing === 'content' && (
        <ThumbnailBackground key={backgroundImagePath ?? 'default'} path={backgroundImagePath}
          size={size} height={height} left={offsetX} top={offsetY} scale={fitScale} />
      )}
      <Canvas style={{ flex: 1 }}>
        <Group transform={groupTransform}>
          {/* §6-2 불빛 러너의 마지막 장면: 옅은 빛 세 겹 + 밝은 중심 선(미리보기·영상과 같은 수치). */}
          {candidate ? <CandidatePresetStill preset={candidate.preset} projected={projected} cumulative={candidate.cumulative}
            totalDistance={candidate.totalDistance} drawSeconds={CANDIDATE_DRAW_SECONDS} holdSeconds={CANDIDATE_LAST_FRAME_HOLD_SECONDS}
            lineColor={lineStyle.color} widthScale={lineStyle.widthScale}
            recordDistanceMeters={candidate.recordDistanceMeters} />
          : preset === 'light-runner' ? <>
            {glowLayers(LIGHT_RUNNER.finishGlowWidth * lineStyle.widthScale, LIGHT_RUNNER.finishGlowStrength).map((layer, i) => (
              <Path key={`glow-${i}`} path={path} style="stroke" strokeWidth={layer.width} strokeCap="round" strokeJoin="round"
                color={withAlpha(light.glow, layer.opacity)} />
            ))}
            <Path path={path} style="stroke" strokeWidth={LIGHT_RUNNER.finishWidth * lineStyle.widthScale} strokeCap="round"
              strokeJoin="round" color={withAlpha(light.colored ? light.core : lineStyle.color, LIGHT_RUNNER.finishOpacity)} />
          </> : preset === 'segment-lighting' ? <>
            {/* §6-3 구간 점등의 마지막 장면: 모든 구간이 켜진 굵고 밝은 선과 옅은 빛 세 겹(미리보기·영상과 같은 수치). */}
            {glowLayers(SEGMENT_LIGHT.glowWidth * lineStyle.widthScale, SEGMENT_LIGHT.glowStrength).map((layer, i) => (
              <Path key={`glow-${i}`} path={path} style="stroke" strokeWidth={layer.width} strokeCap="round" strokeJoin="round"
                color={withAlpha(segmentColors.glow, layer.opacity)} />
            ))}
            <Path path={path} style="stroke" strokeWidth={SEGMENT_LIGHT.lineWidthOn * lineStyle.widthScale} strokeCap="round"
              strokeJoin="round" color={withAlpha(segmentColors.core, SEGMENT_LIGHT.lineOpacityOn)} />
          </> : <Path
            path={path}
            style="stroke"
            strokeWidth={(preset === 'trace' ? 9 : 10) * lineStyle.widthScale}
            strokeCap="round"
            strokeJoin="round"
            color={lineStyle.color}>
            {preset !== 'trace' && <Shadow dx={0} dy={0} blur={60} color={lineStyle.color === '#FFF3EC' ? GLOW : lineStyle.color} />}
          </Path>}
          {preset === 'trace' && projected[0] && <>
            <Circle cx={projected[0].x} cy={projected[0].y} r={15 * lineStyle.widthScale} color="#0B0D10" />
            <Circle cx={projected[0].x} cy={projected[0].y} r={11 * lineStyle.widthScale} color={lineStyle.color} />
          </>}
          {/* §6-2 마무리 뒤 끝점에 남는 작은 점(미리보기·영상과 같은 크기). */}
          {preset === 'light-runner' && projected.length > 0 && <Circle cx={projected[projected.length - 1].x}
            cy={projected[projected.length - 1].y} r={LIGHT_RUNNER.endDotRadius * lineStyle.widthScale}
            color={light.colored ? light.core : lineStyle.color} />}
          {/* 영상의 마지막 정지 장면과 같다. 완주 끝점은 조금 더 크다. */}
          {markers.map(({ point }, index) => point && <SegmentGlowMarker key={index} point={point}
            glowColor={segmentColors.glow} coreColor={segmentColors.core}
            glowRadius={index === markers.length - 1 ? markerSize.finishGlowRadius : markerSize.glowRadius}
            glowOpacity={index === markers.length - 1 ? SEGMENT_LIGHT.finishGlowOpacity : SEGMENT_LIGHT.markerGlowOpacity}
            coreRadius={index === markers.length - 1 ? markerSize.finishCoreRadius : markerSize.coreRadius} />)}
          {/* km 글자는 경로의 회전·크기 변형을 그 자리에서 되돌려 똑바로 둔다(작고 흐린 마지막 상태). */}
          {labelFont && markers.map(({ point, label }, index) => point && label && <Group key={`label-${index}`}
            opacity={SEGMENT_LIGHT.labelSmallOpacity} transform={[
              { translateX: point.x }, { translateY: point.y },
              { scale: 1 / Math.max(0.01, transform.scale) }, { rotate: (-transform.rotationDeg * Math.PI) / 180 },
              { translateX: SEGMENT_LIGHT.labelOffsetX }, { translateY: SEGMENT_LIGHT.labelOffsetY },
              { scale: SEGMENT_LIGHT.labelSmallSize / SEGMENT_LIGHT.labelBigSize },
            ]}>
            <SkiaText x={0} y={0} text={label} font={labelFont} color="#FFFFFF">
              <Shadow dx={0} dy={0} blur={8} color="rgba(0,0,0,0.6)" />
            </SkiaText>
          </Group>)}
        </Group>
      </Canvas>

      <HandDrawingLayer strokes={handDrawing} width={size} height={height}
        offsetX={offsetX} offsetY={offsetY} scale={fitScale} />

      {/* §2-1 "완성된 순간" — 각인도 완주 시점(progressFraction=1)으로 함께. */}
      {run && (
        <Svg
          style={{ position: 'absolute', top: 0, left: 0 }}
          width={size}
          height={height}
          viewBox={`${frame.x} ${frame.y} ${frame.width} ${frame.height}`}>
          <Defs>
            <Filter id="stampGlow" x="-100%" y="-100%" width="300%" height="300%">
              <FeGaussianBlur stdDeviation="6" result="b" />
              <FeMerge>
                <FeMergeNode in="b" />
                <FeMergeNode in="SourceGraphic" />
              </FeMerge>
            </Filter>
          </Defs>
          <StampLayer run={run} config={stampConfig} progressFraction={1} />
        </Svg>
      )}
    </View>
  );
});

function ThumbnailBackground({ path, size, height, left, top, scale }: {
  path?: string; size: number; height: number; left: number; top: number; scale: number;
}) {
  const [failed, setFailed] = useState(false);
  // 기본 배경은 앱 업데이트로 컨테이너 경로가 달라져도 원래 소재를 복원한다.
  const bundled = defaultBackgroundForPath(path);
  const source = bundled?.source ?? (path && !failed
    ? (path.startsWith('/') ? `file://${path}` : path)
    : DEFAULT_BACKGROUNDS[0].source);
  const image = useImage(source, () => setFailed(true));
  const backgroundRect = { x: left, y: top, width: CANVAS_WIDTH * scale, height: CANVAS_HEIGHT * scale };
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Canvas style={{ width: size, height }}>
        {image && <>
          {/* 원본과 같은 좌표에서 가장자리 색을 연장한다. 반투명·별도 확대 때문에 생기던 띠를 없앤다. */}
          <Fill>
            <ImageShader image={image} rect={backgroundRect} fit="cover" tx="clamp" ty="clamp" />
            <Blur blur={size * 0.025} mode="clamp" />
          </Fill>
          <SkiaImage image={image} {...backgroundRect} fit="cover" />
        </>}
      </Canvas>
    </View>
  );
}
