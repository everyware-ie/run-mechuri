import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenHeader } from '@/components/screen-header';
import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import { createBoard, errorText } from '@/lib/drawing';

// FRD: docs/specs/frd/group-drawing.md §2 만들기. 만들 때 내 칸은 채우지 않는다.

export default function NewDrawingScreen() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const create = async () => {
    if (busy) return;
    setBusy(true); setError('');
    try {
      const board = await createBoard('ROWS_4');
      router.replace(`/drawing/${board.id}`);
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader title="함께 그리기" />
      <View style={styles.body}>
        <Text style={styles.title}>이번 주 함께 그리기</Text>
        <Text style={styles.sub}>일요일부터 토요일까지, 2명에서 10명까지 친구들과 칸을 채워요. 만든 뒤에 내 칸도 채울 수 있어요.</Text>
        {!!error && <Text style={styles.error}>{error}</Text>}
      </View>
      <View style={styles.footer}>
        <Pressable onPress={create} disabled={busy} accessibilityRole="button"
          style={({ pressed }) => [styles.cta, pressed && { opacity: 0.8 }]}>
          {busy ? <ActivityIndicator color={Colors.accentText} /> : <Text style={styles.ctaText}>만들고 초대하기</Text>}
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.bg },
  body: { flex: 1, paddingHorizontal: Spacing.md, paddingTop: Spacing.lg, gap: Spacing.sm },
  title: { fontFamily: Fonts.sansBold, fontSize: 26, color: Colors.text },
  sub: { fontFamily: Fonts.sans, fontSize: 14, color: Colors.textMuted, lineHeight: 21 },
  note: { fontFamily: Fonts.sans, fontSize: 12, color: Colors.textMuted },
  error: { fontFamily: Fonts.sans, fontSize: 13, color: Colors.danger },
  footer: { padding: Spacing.md },
  cta: { height: 56, borderRadius: Radius.pill + 2, backgroundColor: Colors.accent, alignItems: 'center', justifyContent: 'center' },
  ctaText: { fontFamily: Fonts.sansBold, fontSize: 16, color: Colors.accentText },
});
