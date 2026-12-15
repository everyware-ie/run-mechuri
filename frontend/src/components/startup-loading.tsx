import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, View } from 'react-native';

import { Colors, Fonts } from '@/constants/theme';

export function StartupLoading() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 5000);
    return () => clearTimeout(timer);
  }, []);

  return (
    <View style={styles.screen}>
      <Image source={require('@/assets/images/splash-icon.png')} style={styles.logo} />
      <Text style={styles.brand}>Runary</Text>
      <ActivityIndicator color={Colors.accent} accessibilityLabel="시작하는 중" />
      <Text style={styles.hint} accessibilityLiveRegion="polite">
        {slow ? '잠시만 기다려 주세요' : ''}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg, alignItems: 'center', justifyContent: 'center', gap: 16 },
  logo: { width: 96, height: 96 },
  brand: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 36, color: Colors.text, marginBottom: 12 },
  hint: { fontFamily: Fonts.sans, fontSize: 14, minHeight: 22, color: Colors.textMuted },
});
