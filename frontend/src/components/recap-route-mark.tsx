import { useEffect, useState } from 'react';
import { Animated, Easing } from 'react-native';
import { Circle, Defs, FeGaussianBlur, Filter, Path, Svg } from 'react-native-svg';

import { Colors } from '@/constants/theme';

// 리캡 시안의 빛나는 경로 그림(R0 배너, R3 모으는 중). 실제 기록이 아니라 장식이다.
const D = 'M70 300c-18-40 6-86 44-104s52-66 92-74 70 20 76 58-30 52-26 86 40 50 22 84-64 38-98 22-36-46-66-40-38 30-44-32z';
// ponytail: 경로 길이를 재지 않고 넉넉한 값으로 둔다. 모양을 바꾸면 다시 맞춘다
const LENGTH = 1000;
const LINE = '#FFB49A';

const AnimatedPath = Animated.createAnimatedComponent(Path);

/**
 * size는 너비. 시안 viewBox(280×270) 비율을 따른다. glow는 viewBox 단위의 빛 번짐 두께로,
 * 작게 그릴수록 키운다(시안: 84px 배너 22, 200px 모으는 중 12). 선·흐림·시작점은 시안 비율을 따른다.
 * drawing이면 경로가 빛으로 그려지는 것을 반복한다(R3).
 */
export function RecapRouteMark({ size, glow = 12, drawing = false }: { size: number; glow?: number; drawing?: boolean }) {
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

  const dashOffset = progress.interpolate({ inputRange: [0, 1], outputRange: [LENGTH, 0] });
  const line = { stroke: LINE, strokeDasharray: drawing ? `${LENGTH}` : undefined, strokeDashoffset: drawing ? dashOffset : 0 };

  return (
    <Svg width={size} height={size * (270 / 280)} viewBox="30 90 280 270" style={{ overflow: 'visible' }}>
      <Defs>
        <Filter id="recap-glow" x="-30%" y="-30%" width="160%" height="160%">
          <FeGaussianBlur stdDeviation={glow * 0.7} />
        </Filter>
      </Defs>
      <AnimatedPath d={D} fill="none" stroke={Colors.accent} strokeWidth={glow} strokeLinecap="round" strokeLinejoin="round"
        opacity={0.55} filter="url(#recap-glow)" strokeDasharray={line.strokeDasharray} strokeDashoffset={line.strokeDashoffset} />
      <AnimatedPath d={D} fill="none" strokeWidth={glow * 0.26} strokeLinecap="round" strokeLinejoin="round" {...line} />
      <Circle cx={70} cy={300} r={glow / 2} fill={Colors.accent} />
    </Svg>
  );
}
