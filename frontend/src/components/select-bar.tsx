import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Colors, FontSize, Fonts } from '@/constants/theme';
import { TAB_BAR_HEIGHT } from '@/state/home-tabs';

// FRD: home-and-library §1-1 영상 목록, group-drawing §1 지난 러너리즈
/** 고르는 동안 하단 탭 자리에 나오는 줄. 탭과 높이가 같아 화면이 움직이지 않는다. */
export function SelectBar({ count, onDelete, onCancel }: { count: number; onDelete: () => void; onCancel?: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { height: TAB_BAR_HEIGHT + insets.bottom, justifyContent: onCancel ? 'space-between' : 'center' }]}>
      {onCancel && (
        <Pressable onPress={onCancel} accessibilityRole="button" style={styles.button}><Text style={styles.cancel}>취소</Text></Pressable>
      )}
      <Pressable disabled={count === 0} onPress={onDelete} accessibilityRole="button" accessibilityState={{ disabled: count === 0 }}
        style={[styles.button, count === 0 && { opacity: 0.35 }]}>
        <Text style={styles.delete}>{count === 0 ? '삭제' : `${count}개 삭제`}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', backgroundColor: Colors.bg, borderTopWidth: 1, borderTopColor: Colors.border, paddingTop: 6, paddingHorizontal: 6 },
  button: { height: 46, justifyContent: 'center', paddingHorizontal: 18 },
  cancel: { fontFamily: Fonts.sans, fontSize: FontSize.name, color: Colors.text },
  delete: { fontFamily: Fonts.sansBold, fontSize: FontSize.name, color: Colors.accentSoftText },
});
