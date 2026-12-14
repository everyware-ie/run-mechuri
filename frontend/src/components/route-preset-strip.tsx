import MaskedView from '@react-native-masked-view/masked-view';
import { useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

const FADE_WIDTH = 14;
const COMPACT_SCREEN_WIDTH = 390;

// 사진 위에서도 배경색은 건드리지 않고, 줄 끝의 칩만 투명하게 만든다.
export function RoutePresetStrip({ children }: { children: ReactNode }) {
  const compact = useWindowDimensions().width < COMPACT_SCREEN_WIDTH;
  const [width, setWidth] = useState(0);
  const [contentWidth, setContentWidth] = useState(0);
  const [scrollX, setScrollX] = useState(0);

  const overflow = width > 0 ? Math.max(0, contentWidth - width) : 0;
  // iOS에서 양끝을 넘어 튕겨도 바깥으로 밀린 거리는 흐림에 반영하지 않는다.
  const offset = Math.min(overflow, Math.max(0, scrollX));
  const left = Math.min(FADE_WIDTH, offset);
  const right = Math.min(FADE_WIDTH, overflow - offset);
  const mask = left > 0 || right > 0 ? (
    <Svg width="100%" height="100%">
      <Defs>
        <LinearGradient id="route-preset-edge" x1="0%" y1="0%" x2="100%" y2="0%">
          <Stop offset={0} stopColor="black" stopOpacity={left > 0 ? 0 : 1} />
          <Stop offset={left / width} stopColor="black" />
          <Stop offset={1 - right / width} stopColor="black" />
          <Stop offset={1} stopColor="black" stopOpacity={right > 0 ? 0 : 1} />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#route-preset-edge)" />
    </Svg>
  ) : <View style={styles.opaque} />;

  return (
    <MaskedView style={[styles.strip, compact && styles.compactStrip]} maskElement={mask}
      androidRenderingMode="software">
      <ScrollView horizontal showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        onLayout={event => setWidth(event.nativeEvent.layout.width)}
        onContentSizeChange={setContentWidth}
        onScroll={event => setScrollX(event.nativeEvent.contentOffset.x)}
        contentContainerStyle={[styles.row, compact && styles.compactRow]}>
        {children}
      </ScrollView>
    </MaskedView>
  );
}

const styles = StyleSheet.create({
  strip: { flex: 1, minWidth: 0, marginHorizontal: 4 },
  compactStrip: { marginHorizontal: 2 },
  row: { flexDirection: 'row', gap: 4 },
  compactRow: { gap: 2 },
  opaque: { ...StyleSheet.absoluteFill, backgroundColor: 'black' },
});
