import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';

import { Colors, FontSize, Fonts } from '@/constants/theme';

export const HINT_MS = 2000;

/** 화면에 들어온 직후 잠깐 보였다 사라지는 안내. 손대는 것을 막지 않고 VoiceOver는 한 번 읽는다. */
export function TimedHint({ text, style, onDone }: { text: string; style?: StyleProp<ViewStyle>; onDone: () => void }) {
  const [opacity] = useState(() => new Animated.Value(0));
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; }, [onDone]);
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(text.replace('\n', ' '));
    Animated.timing(opacity, { toValue: 1, duration: 160, useNativeDriver: true }).start();
    const timer = setTimeout(() => {
      Animated.timing(opacity, { toValue: 0, duration: 260, useNativeDriver: true }).start(() => done.current());
    }, HINT_MS);
    return () => { clearTimeout(timer); opacity.stopAnimation(); };
  }, [opacity, text]);
  return (
    <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.pill, style, { opacity }]}>
      <Text lineBreakStrategyIOS="hangul-word" style={styles.text}>{text}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  pill: { position: 'absolute', alignSelf: 'center', maxWidth: '92%', borderRadius: 22, paddingHorizontal: 18, paddingVertical: 11, backgroundColor: 'rgba(11,13,16,0.86)' },
  text: { fontFamily: Fonts.sans, fontSize: FontSize.note, lineHeight: 20, color: Colors.text, textAlign: 'center' },
});
