import { Pressable, StyleSheet, Text, View } from 'react-native';

import { LABEL } from '@/components/recap-card-parts';
import { RecapRouteMark } from '@/components/recap-route-mark';
import { Colors, FontSize, Fonts, Radius } from '@/constants/theme';
import { RECAP_YEAR } from '@/lib/recap';

// 리캡 시안 R0: 앱을 이미 쓰는 사람의 입구. PRD에 앱 안 입구가 없어 홈 맨 위 배너로 정했다(2026-12-27).
export function RecapBanner({ onPress }: { onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${RECAP_YEAR} 러닝 리캡 만들기`}
      style={({ pressed }) => [styles.banner, pressed && { opacity: 0.85 }]}>
      <View style={styles.text}>
        <Text style={styles.label}>{RECAP_YEAR} RECAP</Text>
        <Text style={styles.title}>2026년 달린 기록으로{'\n'}나만의 리캡을 만들어요</Text>
      </View>
      <RecapRouteMark size={84} glow={22} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: Radius.card, backgroundColor: Colors.bgCard,
    paddingVertical: 12, paddingLeft: 20, paddingRight: 16, borderWidth: 1, borderColor: 'rgba(255,90,43,0.5)',
  },
  text: { flex: 1, gap: 6 },
  label: { fontFamily: LABEL, fontSize: FontSize.badge, letterSpacing: 1.3, color: Colors.accent },
  title: { fontFamily: Fonts.sansBold, fontSize: FontSize.name, lineHeight: 25, color: Colors.text },
});
