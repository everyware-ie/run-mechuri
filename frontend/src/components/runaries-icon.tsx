import Svg, { Path, Rect } from 'react-native-svg';

// 하단 탭의 러너리즈 아이콘. 여러 사람의 러닝을 위아래로 쌓은 한 장이다.
export function RunariesIcon({ size = 26, color }: { size?: number; color: string }) {
  return <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <Rect x={5} y={3} width={14} height={18} rx={3} fill="none" stroke={color} strokeWidth={1.8} />
    <Path d="M5 9h14M5 15h14" stroke={color} strokeWidth={1.8} fill="none" />
  </Svg>;
}
