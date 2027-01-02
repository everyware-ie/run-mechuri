import { SymbolView } from 'expo-symbols';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors, FontSize, Fonts } from '@/constants/theme';

// FRD: docs/specs/frd/export-and-share.md §3 공유, §4 기기에 저장
// 결과물, 공유, 러너리즈 저장 화면의 맨 아래 한 줄. 꽉 찬 주황 버튼은 공유 하나이고 저장은 옆의 아이콘이다.
export function ShareRow({ title, sharing = false, saving = false, saved = false, disabled = false, saveLabel, savePercent, onShare, onSave }: {
  title: string;
  sharing?: boolean;
  saving?: boolean;
  /** 저장 알림이 떠 있는 동안 체크로 바뀐다(§4-4) */
  saved?: boolean;
  /** 다른 일을 하는 중이라 둘 다 누를 수 없다 */
  disabled?: boolean;
  saveLabel: string;
  /** 저장할 영상을 만드는 동안의 진행률. 아직 모르면 null */
  savePercent?: number | null;
  onShare: () => void;
  onSave: () => void;
}) {
  const shareOff = disabled || sharing;
  const saveOff = disabled || saving;
  return (
    <View style={styles.row}>
      <Pressable onPress={onShare} disabled={shareOff} accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ disabled: shareOff, busy: sharing }}
        style={({ pressed }) => [styles.share, (pressed || sharing) && { opacity: 0.7 }, disabled && !sharing && { opacity: 0.35 }]}>
        <Text numberOfLines={1} adjustsFontSizeToFit style={styles.shareText}>{title}</Text>
      </Pressable>
      <Pressable onPress={onSave} disabled={saveOff} accessibilityRole="button" accessibilityLabel={saveLabel} accessibilityState={{ disabled: saveOff, busy: saving }}
        style={({ pressed }) => [styles.save, saved && styles.saved, (pressed || (disabled && !saving)) && { opacity: 0.4 }]}>
        {!saving ? <SymbolView name={saved ? 'checkmark' : 'square.and.arrow.down'} size={22} tintColor={Colors.text} />
          : savePercent == null ? <ActivityIndicator color={Colors.text} />
            : <Text maxFontSizeMultiplier={1.2} style={styles.percent}>{savePercent}%</Text>}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 10 },
  share: { flex: 1, height: 58, borderRadius: 29, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.accent },
  shareText: { fontFamily: Fonts.sansBold, fontSize: FontSize.name, color: Colors.accentText },
  save: { width: 58, height: 58, borderRadius: 29, borderWidth: 1, borderColor: Colors.borderStrong, alignItems: 'center', justifyContent: 'center' },
  saved: { backgroundColor: 'rgba(237,241,245,0.08)' },
  percent: { fontFamily: Fonts.sansBold, fontSize: FontSize.note, color: Colors.text },
});
