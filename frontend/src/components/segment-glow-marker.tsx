import { Circle, RadialGradient } from '@shopify/react-native-skia';
import { memo, type ComponentProps } from 'react';
import type { CanvasPoint } from '@/lib/route-projection';
import { SEGMENT_LIGHT } from '@/lib/segment-lighting';

// 미리보기와 썸네일이 같은 표식을 쓴다. 밝은 점 하나와 은은한 빛(FRD §6-3, 2026-11-30).
// 빛은 반경 그라데이션이라 별도 블러 레이어가 없다.
export const SegmentGlowMarker = memo(function SegmentGlowMarker({ point, glowColor, coreColor, coreRadius, glowRadius,
  glowOpacity = SEGMENT_LIGHT.markerGlowOpacity }: {
  point: CanvasPoint;
  glowColor: string;
  coreColor: string;
  coreRadius: ComponentProps<typeof Circle>['r'];
  glowRadius: ComponentProps<typeof Circle>['r'];
  glowOpacity?: number;
}) {
  const alpha = Math.round(glowOpacity * 255).toString(16).padStart(2, '0');
  return <>
    <Circle cx={point.x} cy={point.y} r={glowRadius} blendMode="plus">
      <RadialGradient c={point} r={glowRadius} colors={[`${glowColor}${alpha}`, `${glowColor}00`]} />
    </Circle>
    <Circle cx={point.x} cy={point.y} r={coreRadius} color={coreColor} />
  </>;
});
