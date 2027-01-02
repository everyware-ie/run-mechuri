import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { Colors, FontSize, Fonts } from '@/constants/theme';
import type { ExportFormat } from '@/hooks/use-still-image';

const OPTIONS: { value: ExportFormat; label: string }[] = [
  { value: 'video', label: '영상' },
  { value: 'photo', label: '사진' },
];

// FRD: export-and-share §1-1 영상과 사진
// 결과물, 공유, 러너리즈 저장 화면의 맨 위 가운데에 같이 쓴다. 주황은 주 버튼 몫이라 고른 쪽은 밝은 바탕으로만 구분한다.
export function ExportFormatToggle({ value, onChange, style }: {
  value: ExportFormat;
  onChange: (format: ExportFormat) => void;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="내보낼 형식" style={[styles.group, style]}>
      {OPTIONS.map(option => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ selected, checked: selected }}
            hitSlop={{ top: 4, bottom: 4 }}
            onPress={() => onChange(option.value)}
            style={[styles.option, selected && styles.optionSelected]}>
            <Text style={[styles.label, selected && styles.labelSelected]}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  group: {
    flexDirection: 'row',
    gap: 2,
    padding: 3,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.bgCard,
  },
  option: { width: 94, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  optionSelected: { backgroundColor: 'rgba(237,241,245,0.13)' },
  label: { fontFamily: Fonts.sans, fontSize: FontSize.body, color: Colors.textMuted },
  labelSelected: { fontFamily: Fonts.sansBold, color: Colors.text },
});
