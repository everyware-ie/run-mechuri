import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Colors, Fonts } from '@/constants/theme';
import { SLOW_AFTER_MS } from '@/lib/drawing';

// FRD: docs/specs/frd/group-drawing.md §1 불러오는 동안
/** 화면 전체를 기다린다. 서버가 쉬다 깨어나면 20초 넘게 걸려서, 멈춘 것처럼 보이지 않게 한 줄을 더 보인다. */
export function Loading({ label }: { label: string }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <View style={styles.box}>
      <ActivityIndicator color={Colors.text} accessibilityLabel={label} />
      <Text style={styles.text} accessibilityLiveRegion="polite">{slow ? '잠시만 기다려 주세요' : ''}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', gap: 16 },
  text: { fontFamily: Fonts.sans, fontSize: 14, minHeight: 22, color: Colors.textMuted },
});
