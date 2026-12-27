import { useEffect, useMemo, useState } from 'react';
import { Animated, Easing } from 'react-native';
import { Circle, Defs, FeGaussianBlur, Filter, Path, Svg } from 'react-native-svg';

import { Colors } from '@/constants/theme';
import { projectPoints, toSvgPath, type Point } from '@/lib/route-projection';

// 리캡 시안의 빛나는 경로 그림. points가 없으면 장식 그림(R0 배너, R3 모으는 중, 예시 리캡)이고,
// 있으면 그날의 실제 경로를 지도 없이 같은 모양으로 그린다(카드 5·7, PRD "올해 내가 달린 길").
const DECOR = { d: 'M70 300c-18-40 6-86 44-104s52-66 92-74 70 20 76 58-30 52-26 86 40 50 22 84-64 38-98 22-36-46-66-40-38 30-44-32z', box: [30, 90, 280, 270], start: [70, 300] };
// ponytail: 장식 경로의 길이를 재지 않고 넉넉한 값으로 둔다. 모양을 바꾸면 다시 맞춘다
const DECOR_LENGTH = 1000;
const LINE = '#FFB49A';

const AnimatedPath = Animated.createAnimatedComponent(Path);

/** 실제 경로를 박스에 꼭 맞게 그린다. 여백은 긴 변의 12% */
function shapeOf(points: Point[]) {
  const projected = projectPoints(points);
  if (projected.length < 2) return null;
  const xs = projected.map(p => p.x), ys = projected.map(p => p.y);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const pad = Math.max(maxX - minX, maxY - minY) * 0.12;
  return {
    d: toSvgPath(projected),
    box: [minX - pad, minY - pad, maxX - minX + pad * 2, maxY - minY + pad * 2],
    start: [projected[0].x, projected[0].y],
  };
}

/**
 * size는 너비, height를 생략하면 시안 비율(280×270)이다. glow는 같은 크기로 그린 장식 그림 기준의 빛 번짐 두께로,
 * 작게 그릴수록 키운다(시안: 84px 배너 22, 200px 모으는 중 12). 선·흐림·시작점은 시안 비율을 따른다.
 * drawing이면 장식 경로가 빛으로 그려지는 것을 반복한다(R3).
 */
export function RecapRouteMark({ size, height, glow = 12, drawing = false, points }: {
  size: number; height?: number; glow?: number; drawing?: boolean; points?: Point[];
}) {
  const shape = useMemo(() => (points ? shapeOf(points) : DECOR), [points]);
  const [progress] = useState(() => new Animated.Value(drawing ? 0 : 1));

  useEffect(() => {
    if (!drawing) return;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(progress, { toValue: 1, duration: 2200, easing: Easing.inOut(Easing.cubic), useNativeDriver: false }),
      Animated.delay(500),
      Animated.timing(progress, { toValue: 0, duration: 0, useNativeDriver: false }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [drawing, progress]);

  if (!shape) return null;
  const boxHeight = height ?? size * (270 / 280);
  const [x, y, w, h] = shape.box;
  // 박스가 화면에 맞춰 줄어드는 비율만큼 두께를 키워, 어떤 경로든 장식 그림과 같은 픽셀 두께로 보이게 한다
  const width = glow * Math.max(w / size, h / boxHeight) * (size / 280);
  const dashOffset = progress.interpolate({ inputRange: [0, 1], outputRange: [DECOR_LENGTH, 0] });
  const dash = drawing ? { strokeDasharray: `${DECOR_LENGTH}`, strokeDashoffset: dashOffset } : {};

  return (
    <Svg width={size} height={boxHeight} viewBox={`${x} ${y} ${w} ${h}`} style={{ overflow: 'visible' }}>
      <Defs>
        <Filter id="recap-glow" x="-30%" y="-30%" width="160%" height="160%">
          <FeGaussianBlur stdDeviation={width * 0.7} />
        </Filter>
      </Defs>
      <AnimatedPath d={shape.d} fill="none" stroke={Colors.accent} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round"
        opacity={0.55} filter="url(#recap-glow)" {...dash} />
      <AnimatedPath d={shape.d} fill="none" stroke={LINE} strokeWidth={width * 0.26} strokeLinecap="round" strokeLinejoin="round" {...dash} />
      <Circle cx={shape.start[0]} cy={shape.start[1]} r={width / 2} fill={Colors.accent} />
    </Svg>
  );
}
