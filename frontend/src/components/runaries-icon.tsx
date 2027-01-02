import Svg, { Circle, G, Path } from 'react-native-svg';

import { Colors } from '@/constants/theme';

// 러너리즈 아이콘. 나란히 붙은 메추리 둘이다. 러닝 탭의 혼자 달리는 메추리와 짝을 이룬다.
// 채운 모양에서는 눈을 바탕색(cut)으로 뚫린 것처럼 그린다.
export function RunariesIcon({ size = 28, color, filled = false, cut = Colors.bg }: { size?: number; color: string; filled?: boolean; cut?: string }) {
  const fill = filled ? color : 'none';
  const eye = filled ? cut : color;
  return <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <G stroke={color} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" fill={fill}>
      {/* 뒤에 선 메추리. 앞 메추리와 겹치는 쪽은 미리 잘라 둔 모양이다 */}
      <Path d={filled ? 'M11 7.61A4.9 4.9 0 1 1 17.13 13.96A7.5 7.5 0 0 0 11 7.61Z' : 'M10.9 7.9A4.9 4.9 0 1 1 16.84 14.04'} />
      <Path d="M20.3 7.9 22.7 9.3 20.3 10.6" />
      <Path d="M15.3 4.3C14.9 2.7 15.9 1.5 17.4 1.5" fill="none" />
      <Circle cx={17.6} cy={8.4} r={0.95} fill={eye} stroke="none" />
      <Circle cx={9.7} cy={15} r={5.4} />
      <Path d="M4.5 13.5 1.6 15 4.5 16.4" />
      <Path d="M9.8 9.5C9.8 8 8.9 7 7.4 7.1" fill="none" />
      <Circle cx={7.5} cy={14} r={0.95} fill={eye} stroke="none" />
    </G>
  </Svg>;
}
