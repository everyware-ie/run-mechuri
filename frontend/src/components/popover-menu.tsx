import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Colors, FontSize, Fonts } from '@/constants/theme';

export type MenuItem = { title: string; icon: SymbolViewProps['name']; danger?: boolean; onPress: () => void };

/**
 * 오른쪽 위 `⋯` 아래에 뜨는 작은 메뉴. 화면의 맨 위 View의 마지막 자식으로 둔다.
 * Modal로 띄우지 않는다. 닫히는 중인 Modal 위에서는 이어서 띄우는 알림 창이 사라진다.
 */
export function PopoverMenu({ visible, items, onClose }: { visible: boolean; items: MenuItem[]; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  if (!visible) return null;
  return (
    <View style={StyleSheet.absoluteFill} accessibilityViewIsModal onAccessibilityEscape={onClose}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="메뉴 닫기" />
      <View style={[styles.menu, { top: insets.top + 50 }]}>
        {items.map((item, i) => (
          <Pressable key={item.title} onPress={() => { onClose(); item.onPress(); }} accessibilityRole="button" accessibilityLabel={item.title}
            style={({ pressed }) => [styles.row, i > 0 && styles.line, pressed && { opacity: 0.6 }]}>
            <Text style={[styles.text, item.danger && { color: Colors.accentSoftText }]}>{item.title}</Text>
            <SymbolView name={item.icon} size={20} tintColor={item.danger ? Colors.accentSoftText : Colors.text} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  menu: {
    position: 'absolute', right: 16, width: 190, borderRadius: 18, backgroundColor: Colors.bgRaised, borderWidth: 1, borderColor: Colors.border,
    shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 16, shadowOffset: { width: 0, height: 12 },
  },
  row: { minHeight: 54, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  line: { borderTopWidth: 1, borderTopColor: Colors.border },
  text: { fontFamily: Fonts.sans, fontSize: FontSize.name, color: Colors.text },
});
