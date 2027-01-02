import { Pressable, StyleSheet, Text } from 'react-native';

import { Colors, FontSize, Fonts } from '@/constants/theme';

/** 줄 안의 작은 버튼. 꽉 채운 주황은 화면에 하나만 두므로 옅은 주황 바탕이다(home-running-tabs §2). */
export function SoftButton({ title, label, onPress }: { title: string; label?: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label ?? title} hitSlop={6}
      style={({ pressed }) => [styles.button, pressed && { opacity: 0.6 }]}>
      <Text style={styles.text}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { height: 44, borderRadius: 22, paddingHorizontal: 18, justifyContent: 'center', backgroundColor: Colors.accentSoft },
  text: { fontFamily: Fonts.sansBold, fontSize: FontSize.body, color: Colors.accentSoftText },
});
