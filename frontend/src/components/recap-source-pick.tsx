import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { LABEL } from '@/components/recap-card-parts';
import { Colors, Fonts } from '@/constants/theme';
import { RECAP_YEAR, type RecapSource } from '@/lib/recap';

// 시안 R3b 기록 출처 고르기. FRD §1 집계 범위: 건강 앱에 달리기를 저장한 앱이 둘 이상이면 하나만 고른다.
// 같은 러닝을 두 앱이 각각 저장하면 두 번 세지기 때문에 합치지 않는다. 기본 선택은 맨 앞(기록이 가장 많은 앱).

const BADGE: Record<string, { bg: string; letter: string; hint: string }> = {
  'com.apple.health': { bg: '#C7F25C', letter: '피', hint: '워치 운동 앱' },
  'com.mechuri.runmechuri': { bg: Colors.accent, letter: 'R', hint: '이 앱에서 측정' },
};

const summary = (s: RecapSource) => `${s.count}회 · ${Math.round(s.meters / 1000).toLocaleString()} km`;

export function RecapSourcePick({ sources, onPick, onClose }: { sources: RecapSource[]; onPick: (s: RecapSource) => void; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const [chosen, setChosen] = useState(sources[0]);

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.nav}>
        <Pressable onPress={onClose} hitSlop={8} accessibilityRole="button" accessibilityLabel="닫기" style={styles.iconBtn}>
          <SymbolView name="xmark" size={18} tintColor={Colors.text} />
        </Pressable>
      </View>
      <View style={[styles.body, { paddingBottom: insets.bottom + 34 }]}>
        <Text style={styles.mono}>{RECAP_YEAR} RECAP · 기록 고르기</Text>
        <Text style={styles.title}>어떤 앱 기록으로 만들까요?</Text>
        <Text style={styles.sub}>건강 앱에 여러 앱의 달리기 기록이 있어요. 리캡에 쓸 앱 하나를 골라 주세요.</Text>
        <ScrollView style={{ marginTop: 14, flexGrow: 0 }}>
          {sources.map(s => {
            const on = s.id === chosen.id;
            const badge = BADGE[s.id] ?? { bg: Colors.text, letter: s.name.slice(0, 1).toUpperCase(), hint: '건강 앱에 저장된 기록' };
            return (
              <Pressable key={s.id} onPress={() => setChosen(s)} accessibilityRole="radio" accessibilityState={{ checked: on }} style={styles.option}>
                <View style={[styles.radio, on && styles.radioOn]} />
                <View style={[styles.badge, { backgroundColor: badge.bg }]}><Text style={styles.badgeText}>{badge.letter}</Text></View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.name} numberOfLines={1}>{s.name}</Text>
                  <Text style={styles.hint}>{badge.hint}</Text>
                </View>
                <Text style={[styles.count, !on && { color: Colors.textMuted }]}>{summary(s)}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
        <View style={{ flex: 1 }} />
        <View style={styles.total}>
          <Text style={styles.hint}>{chosen.name} 기록으로 만들어요</Text>
          <Text style={styles.totalValue}>{summary(chosen)}</Text>
        </View>
        <Pressable onPress={() => onPick(chosen)} accessibilityRole="button" style={({ pressed }) => [styles.primary, pressed && { opacity: 0.85 }]}>
          <Text style={styles.primaryText}>이 기록으로 리캡 만들기</Text>
        </Pressable>
      </View>
    </View>
  );
}

// 시안 R3b 값
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  nav: { height: 44, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, paddingHorizontal: 24, paddingTop: 4 },
  mono: { fontFamily: LABEL, fontSize: 11, lineHeight: 15, letterSpacing: 1.3, color: Colors.textMuted },
  title: { fontFamily: Fonts.sansBold, fontSize: 26, lineHeight: 36, letterSpacing: -0.4, color: Colors.text, marginTop: 10 },
  sub: { fontFamily: Fonts.sans, fontSize: 15, lineHeight: 24, color: Colors.textMuted, marginTop: 6 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: 'rgba(237,241,245,0.07)' },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: 'rgba(237,241,245,0.35)' },
  radioOn: { borderWidth: 6, borderColor: Colors.accent },
  badge: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontFamily: Fonts.sansBold, fontSize: 15, color: Colors.bg },
  name: { fontFamily: Fonts.sansBold, fontSize: 16, color: Colors.text },
  hint: { fontFamily: Fonts.sans, fontSize: 13, lineHeight: 19, color: Colors.textMuted },
  count: { fontFamily: Fonts.sansBold, fontSize: 14, color: Colors.text },
  total: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingHorizontal: 2, paddingBottom: 12 },
  totalValue: { fontFamily: Fonts.sansBold, fontSize: 18, color: Colors.text },
  primary: { height: 56, borderRadius: 28, backgroundColor: Colors.accent, alignItems: 'center', justifyContent: 'center' },
  primaryText: { fontFamily: Fonts.sansBold, fontSize: 17, color: Colors.accentText },
});
