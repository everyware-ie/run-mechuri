import { StyleSheet, Text, View } from 'react-native';

import { Colors, Fonts } from '@/constants/theme';
import { BigButton, BottomSheet } from './sheet';

// FRD: docs/specs/frd/group-drawing.md §16 알림
/** 처음 올린 다음에 먼저 묻는다. iOS 허용 창은 한 번 거절하면 앱에서 다시 띄울 수 없어서 `알려 주세요`를 누를 때만 띄운다. */
export function PushAskSheet({ visible, onAnswer }: { visible: boolean; onAnswer: (yes: boolean) => void }) {
  return (
    <BottomSheet visible={visible} onClose={() => onAnswer(false)}>
      <View style={styles.text}>
        <Text accessibilityRole="header" style={styles.title}>친구가 올리면 알려 드릴까요?</Text>
        <Text style={styles.sub}>끝나기 전날과 완성됐을 때도 알림</Text>
      </View>
      <BigButton title="알려 주세요" onPress={() => onAnswer(true)} />
      <BigButton title="괜찮아요" tone="text" onPress={() => onAnswer(false)} />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  text: { gap: 6, marginBottom: 6 },
  title: { fontFamily: Fonts.sansBold, fontSize: 22, color: Colors.text },
  sub: { fontFamily: Fonts.sans, fontSize: 15, lineHeight: 22, color: Colors.textMuted },
});
