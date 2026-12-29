import { useIsFocused } from 'expo-router';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Colors, Fonts, Radius } from '@/constants/theme';

// 러너리즈의 아래 창과 가운데 창. FRD: docs/specs/frd/group-drawing.md §1, §2

type Props = { visible: boolean; onClose: () => void; children: ReactNode };

/**
 * 아래에서 올라오는 창. 창을 연 채 초대 링크나 알림으로 다른 화면이 열리면 그 화면을 가리지 않게 감추고, 돌아오면 그대로 보인다. overlay는 창 위에 겹쳐 띄우는 것(달력)이고 창의 높이를 바꾸지 않는다.
 * 뒤 화면은 Modal이 이미 가린다. 창에 accessibilityViewIsModal을 주면 겹쳐 띄운 달력과 바깥의 닫기를 VoiceOver가 읽지 못한다.
 */
export function BottomSheet({ visible, onClose, children, overlay, onSheetLayout, onDismissed }: Props & {
  overlay?: ReactNode; onSheetLayout?: (e: LayoutChangeEvent) => void;
  /** 창이 다 내려간 뒤. iOS가 띄우는 창(건강 앱 권한)은 이때부터 열어야 한다 */
  onDismissed?: () => void;
}) {
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  return (
    <Modal visible={visible && focused} transparent animationType="fade" onRequestClose={onClose} onDismiss={onDismissed}>
      <KeyboardAvoidingView behavior="padding" style={styles.bottom}>
        <Pressable style={styles.scrim} onPress={onClose} accessibilityRole="button" accessibilityLabel="닫기" />
        <View onLayout={onSheetLayout} style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 20) + 4 }]}>
          {children}
        </View>
        {overlay}
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** 가운데 창. 입력이나 되돌릴 수 없는 일을 물을 때 쓴다. */
export function CenterDialog({ visible, onClose, title, children }: Props & { title: string }) {
  const focused = useIsFocused();
  return (
    <Modal visible={visible && focused} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={styles.center}>
        <Pressable style={styles.scrim} onPress={onClose} accessibilityRole="button" accessibilityLabel="닫기" />
        <View style={styles.dialog}>
          <Text lineBreakStrategyIOS="hangul-word" style={styles.dialogTitle}>{title}</Text>
          {children}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** 가운데 창의 설명 */
export const DialogText = ({ children }: { children: ReactNode }) => <Text style={styles.dialogText}>{children}</Text>;

export function MenuRow({ title, onPress, danger, center, disabled }: { title: string; onPress: () => void; danger?: boolean; center?: boolean; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => [styles.menu, center && { alignItems: 'center' }, (pressed || disabled) && { opacity: 0.6 }]}>
      <Text style={[styles.menuText, danger && { color: '#FF8A65' }]}>{title}</Text>
    </Pressable>
  );
}

const TONES = {
  primary: { box: { backgroundColor: Colors.accent }, text: { color: Colors.accentText } },
  gray: { box: { backgroundColor: 'rgba(237,241,245,0.09)' }, text: { color: Colors.text } },
  text: { box: {}, text: { color: Colors.textMuted, fontFamily: Fonts.sans } },
  soft: { box: {}, text: { color: Colors.textSub, fontFamily: Fonts.sans } },
} as const;

/** 창과 화면 아래의 큰 버튼. */
export function BigButton({ title, onPress, tone = 'primary', disabled, busy }: {
  title: string; onPress: () => void; tone?: keyof typeof TONES; disabled?: boolean; busy?: boolean;
}) {
  const t = TONES[tone];
  return (
    <Pressable onPress={onPress} disabled={disabled || busy} accessibilityRole="button" accessibilityState={{ disabled: !!disabled, busy: !!busy }}
      style={({ pressed }) => [styles.button, (tone === 'text' || tone === 'soft') && styles.buttonLow, t.box, disabled && { opacity: 0.35 }, (pressed || busy) && { opacity: 0.7 }]}>
      <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.buttonText, t.text]}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bottom: { flex: 1, justifyContent: 'flex-end' },
  center: { flex: 1, justifyContent: 'center', paddingHorizontal: 28 },
  scrim: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)' },
  sheet: { backgroundColor: Colors.bgToast, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingTop: 22, paddingHorizontal: 18, gap: 12 },
  dialog: { backgroundColor: Colors.bgToast, borderRadius: Radius.card, padding: 20, gap: 12 },
  dialogTitle: { fontFamily: Fonts.sansBold, fontSize: 21, lineHeight: 28, color: Colors.text, textAlign: 'center' },
  dialogText: { fontFamily: Fonts.sans, fontSize: 15, lineHeight: 22, color: Colors.textMuted, textAlign: 'center' },
  menu: { height: 54, justifyContent: 'center' },
  menuText: { fontFamily: Fonts.sansBold, fontSize: 16, color: Colors.text },
  button: { height: 54, borderRadius: Radius.pill + 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  buttonLow: { height: 44 },
  buttonText: { fontFamily: Fonts.sansBold, fontSize: 16 },
});
