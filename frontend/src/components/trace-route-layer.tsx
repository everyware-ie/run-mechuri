import { Circle, Group, Path, Skia, type SkPath } from '@shopify/react-native-skia';
import { memo, useMemo } from 'react';
import type { SharedValue } from 'react-native-reanimated';
import type { CanvasPoint } from '@/lib/route-projection';
import { TRACE } from '@/lib/trace-style';

/** 배경을 지우지 않고 경로만 원형으로 잘라 시작점 둘레를 비운다. */
export const TraceRouteLayer = memo(function TraceRouteLayer({ path, startPoint, color, widthScale, end = 1 }: {
  path: SkPath;
  startPoint?: CanvasPoint;
  color: string;
  widthScale: number;
  end?: number | SharedValue<number>;
}) {
  const x = startPoint?.x, y = startPoint?.y;
  const clip = useMemo(() => {
    if (x === undefined || y === undefined) return undefined;
    return Skia.PathBuilder.Make().addCircle(x, y, (TRACE.dotRadius + TRACE.gap) * widthScale).detach();
  }, [x, y, widthScale]);
  return <Group>
    <Group clip={clip} invertClip>
      <Path path={path} start={0} end={end} style="stroke" strokeWidth={TRACE.lineWidth * widthScale}
        strokeCap="round" strokeJoin="round" color={color} />
    </Group>
    {startPoint && <Circle cx={startPoint.x} cy={startPoint.y} r={TRACE.dotRadius * widthScale} color={color} />}
  </Group>;
});
