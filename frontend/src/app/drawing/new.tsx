import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenHeader } from '@/components/screen-header';
import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import { LAYOUTS, cellRects, createBoard, errorText, type Layout } from '@/lib/drawing';

// FRD: docs/specs/frd/group-drawing.md §2 만들기. 만들 때 내 칸은 채우지 않는다.

export default function NewDrawingScreen() {
  const [layout, setLayout] = useState<Layout>('GRID_2X2');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const create = async () => {
    if (busy) return;
    setBusy(true); setError('');
    try {
      const board = await createBoard(layout);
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
        <Text style={styles.sub}>일요일부터 토요일까지, 4칸을 친구들과 채워요. 만든 뒤에 내 칸도 채울 수 있어요.</Text>
        <Text style={styles.label}>칸 배치</Text>
        <View style={styles.options}>
          {LAYOUTS.map((l) => {
            const selected = l.id === layout;
            return (
              <Pressable key={l.id} onPress={() => setLayout(l.id)} accessibilityRole="radio"
                accessibilityState={{ selected }} style={[styles.option, selected && styles.optionOn]}>
                <Mini layout={l.id} on={selected} />
                <Text style={[styles.optionName, selected && { color: Colors.text }]}>{l.name}</Text>
                <Text style={styles.hint}>{l.hint}</Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={styles.note}>배치는 한 칸이라도 채워지면 바꿀 수 없어요.</Text>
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

function Mini({ layout, on }: { layout: Layout; on: boolean }) {
  const W = 54, H = 96;
  const k = W / 1080;
  return (
    <View style={{ width: W, height: H }}>
      {cellRects(layout, undefined, 12).map((r, i) => (
        <View key={i} style={{
          position: 'absolute', left: r.x * k, top: r.y * k, width: r.width * k, height: r.height * k,
          backgroundColor: on ? Colors.accent : Colors.borderStrong, opacity: on ? 0.9 : 0.6, borderRadius: 3,
        }} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.bg },
  body: { flex: 1, paddingHorizontal: Spacing.md, paddingTop: Spacing.lg, gap: Spacing.sm },
  title: { fontFamily: Fonts.sansBold, fontSize: 26, color: Colors.text },
  sub: { fontFamily: Fonts.sans, fontSize: 14, color: Colors.textMuted, lineHeight: 21 },
  label: { fontFamily: Fonts.sans, fontSize: 12, color: Colors.textMuted, marginTop: Spacing.md },
  options: { flexDirection: 'row', gap: Spacing.sm },
  option: {
    flex: 1, alignItems: 'center', gap: 8, paddingVertical: Spacing.md, borderRadius: Radius.card,
    borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.bgCard,
  },
  optionOn: { borderColor: Colors.accent },
  optionName: { fontFamily: Fonts.sansBold, fontSize: 15, color: Colors.textMuted },
  hint: { fontFamily: Fonts.sans, fontSize: 11, color: Colors.textMuted, textAlign: 'center' },
  note: { fontFamily: Fonts.sans, fontSize: 12, color: Colors.textMuted },
  error: { fontFamily: Fonts.sans, fontSize: 13, color: Colors.danger },
  footer: { padding: Spacing.md },
  cta: { height: 56, borderRadius: Radius.pill + 2, backgroundColor: Colors.accent, alignItems: 'center', justifyContent: 'center' },
  ctaText: { fontFamily: Fonts.sansBold, fontSize: 16, color: Colors.accentText },
});
