import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Colors, FontSize, Fonts } from '@/constants/theme';

/** 탭 화면의 맨 윗줄. 왼쪽에 큰 제목, 오른쪽에 그 화면의 동작 하나. */
export function TabTitle({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <View style={styles.row}>
      <Text accessibilityRole="header" numberOfLines={1} style={styles.title}>{title}</Text>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  title: { flexShrink: 1, fontFamily: Fonts.sansBold, fontSize: FontSize.title, letterSpacing: -0.6, color: Colors.text },
});
