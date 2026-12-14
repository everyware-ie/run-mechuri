import { Image, View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import type { DiaryMarker } from '@/lib/diary-marker-store';

// 두 이미지의 첫 칸은 달리는 자세다. 나머지 칸은 한 번의 보폭을 이룬다.
const STRIDE_SPRITES = {
  quail: require('@/assets/diary/quail-stride.png'),
  person: require('@/assets/diary/person-stride.png'),
};
const STRIDE_FRAMES = 25;
const CYCLE_MS = 680;
const RUN_MS = CYCLE_MS * 3;
const STAGGER_MS = 110;
export const DIARY_STRIDE_DURATION_MS = RUN_MS + STAGGER_MS * 6;

type StrideMarkerProps = { marker: DiaryMarker; size: number };

export function DiaryStrideMarker({ marker, size, elapsed, order }: StrideMarkerProps & {
  elapsed?: SharedValue<number>;
  order: number;
}) {
  return (
    <View style={{ width: size, height: size, overflow: 'hidden' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {elapsed
        ? <MovingStride marker={marker} size={size} elapsed={elapsed} order={order} />
        : <StrideStrip marker={marker} size={size} />}
    </View>
  );
}

function StrideStrip({ marker, size }: StrideMarkerProps) {
  return <Image source={STRIDE_SPRITES[marker]} resizeMode="stretch" fadeDuration={0} style={{ width: size * STRIDE_FRAMES, height: size }} />;
}

function MovingStride({ marker, size, elapsed, order }: StrideMarkerProps & {
  elapsed: SharedValue<number>;
  order: number;
}) {
  const motionStyle = useAnimatedStyle(() => {
    const time = elapsed.get() - order * STAGGER_MS;
    const frame = time > 0 && time < RUN_MS
      ? Math.floor((time % CYCLE_MS) / CYCLE_MS * STRIDE_FRAMES)
      : 0;
    return { transform: [{ translateX: -frame * size }] };
  });

  return <Animated.View style={motionStyle}><StrideStrip marker={marker} size={size} /></Animated.View>;
}
