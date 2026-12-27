import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Path, Svg } from 'react-native-svg';

import { RecapRouteMark } from '@/components/recap-route-mark';
import { Colors, Fonts } from '@/constants/theme';
import { goBackOrHome } from '@/lib/navigation';
import { buildRecap, RECAP_YEAR, type Recap } from '@/lib/recap';
import { SAMPLE_RECAP } from '@/lib/recap-sample';

import HealthKitBridge from '../../modules/health-kit-bridge/src/HealthKitBridgeModule';

// PRD: 2026 러닝 리캡 "들어오기까지", "기록이 적거나 읽히지 않을 때". 시안 R2 첫 실행, R3 모으는 중, E1 기록 없음.
// 로그인은 홈 배너에서 확인하고 들어온다(앱 전체 로그인 필수).

type Phase =
  | { name: 'intro' }
  | { name: 'loading' }
  | { name: 'empty' }
  | { name: 'error' }
  | { name: 'ready'; recap: Recap; sample: boolean };

const dotted = (key: string) => key.replace(/-/g, '.');

export default function RecapScreen() {
  const insets = useSafeAreaInsets();
  const [phase, setPhase] = useState<Phase>({ name: 'intro' });
  const [settingsError, setSettingsError] = useState('');
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);

  const start = useCallback(async () => {
    setPhase({ name: 'loading' });
    try {
      // 공통 규칙 §1-3: 아직 응답하지 않은 항목만 묻는다. 거절해도 조회는 하고, 0건이면 E1로 간다
      await HealthKitBridge.requestAuthorization();
      const recap = buildRecap(await HealthKitBridge.getRecapRuns(RECAP_YEAR), RECAP_YEAR, new Date());
      if (alive.current) setPhase(recap ? { name: 'ready', recap, sample: false } : { name: 'empty' });
    } catch {
      if (alive.current) setPhase({ name: 'error' });
    }
  }, []);

  const openSettings = () => {
    setSettingsError('');
    void Linking.openSettings().catch(() => setSettingsError('설정을 열지 못했어요. 아이폰 설정 → 앱 → Runary에서 건강 데이터 접근을 확인해 주세요.'));
  };

  const today = new Date();
  const range = `${RECAP_YEAR}.01.01 ~ ${String(today.getMonth() + 1).padStart(2, '0')}.${String(today.getDate()).padStart(2, '0')}`;

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.nav}>
        <Pressable onPress={goBackOrHome} hitSlop={8} accessibilityRole="button" accessibilityLabel="닫기" style={styles.iconBtn}>
          <SymbolView name="xmark" size={18} tintColor={Colors.text} />
        </Pressable>
      </View>

      {phase.name === 'intro' && (
        <View style={[styles.body, { paddingBottom: insets.bottom + 34 }]}>
          {/* ponytail: 완성 예시(한 장 요약 카드)는 카드 7을 만드는 3b에서 이 자리에 넣는다 */}
          <View style={{ flex: 1 }} />
          <View style={styles.introText}>
            <Text style={styles.mono}>{RECAP_YEAR} RUNNING RECAP</Text>
            <Text style={styles.title}>{RECAP_YEAR} 러닝 리캡</Text>
            <Text style={styles.sub}>올해 Apple 건강에 저장된 달리기로 만들어요</Text>
          </View>
          <PrimaryButton title="내 러닝 리캡 만들기" onPress={() => { void start(); }} />
        </View>
      )}

      {phase.name === 'loading' && (
        <View style={[styles.body, styles.center, { gap: 28 }]}>
          <RecapRouteMark size={200} drawing />
          <View style={{ alignItems: 'center', gap: 8 }}>
            <Text style={styles.loadingTitle}>올해 달린 날을 모으고 있어요</Text>
            <Text style={styles.mono}>{range}</Text>
          </View>
        </View>
      )}

      {(phase.name === 'empty' || phase.name === 'error') && (
        <View style={[styles.body, { justifyContent: 'center', gap: 14 }]}>
          <Svg width={120} height={80} viewBox="0 0 120 80">
            <Path d="M8 66c18-4 22-36 44-40s26 24 46 20 14-30 18-36" fill="none" stroke={Colors.textMuted} strokeWidth={2} strokeLinecap="round" strokeDasharray="2 7" />
          </Svg>
          {phase.name === 'empty' ? (
            <>
              <Text style={styles.title}>올해 읽을 수 있는 러닝 기록이 없어요.</Text>
              <Text style={styles.sub}>건강 앱에 달리기 기록이 있는지, Runary가 운동 기록을 읽을 수 있게 허용했는지 확인해 주세요.</Text>
              <View style={{ height: 30 }} />
              <SecondaryButton title="건강 앱 접근 설정 확인" onPress={openSettings} />
              {!!settingsError && <Text style={styles.error}>{settingsError}</Text>}
            </>
          ) : (
            <>
              <Text style={styles.title}>기록을 읽지 못했어요.</Text>
              <Text style={styles.sub}>잠시 뒤 다시 시도해 주세요.</Text>
              <View style={{ height: 30 }} />
              <SecondaryButton title="다시 시도" onPress={() => { void start(); }} />
            </>
          )}
          <Pressable onPress={() => setPhase({ name: 'ready', recap: SAMPLE_RECAP, sample: true })} accessibilityRole="button" style={styles.linkBtn}>
            <Text style={styles.link}>예시 리캡 보기</Text>
          </Pressable>
        </View>
      )}

      {phase.name === 'ready' && (
        // ponytail: 카드 화면은 3b에서 이 자리를 바꾼다. 지금은 조회 결과를 확인할 수 있게 숫자만 보인다
        <View style={[styles.body, styles.center, { gap: 8 }]}>
          {phase.sample && <Text style={styles.mono}>예시</Text>}
          <Text style={styles.title}>{(phase.recap.totals.distanceMeters / 1000).toFixed(1)} km</Text>
          <Text style={styles.sub}>
            {phase.recap.totals.runs}회 · {phase.recap.totals.days}일 · 실내 {phase.recap.totals.indoorRuns}회
          </Text>
          <Text style={styles.mono}>{dotted(phase.recap.asOfDate.slice(5))} 기준</Text>
        </View>
      )}
    </View>
  );
}

function PrimaryButton({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.primary, pressed && { opacity: 0.85 }]}>
      <Text style={styles.primaryText}>{title}</Text>
    </Pressable>
  );
}

function SecondaryButton({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.secondary, pressed && { opacity: 0.6 }]}>
      <Text style={styles.secondaryText}>{title}</Text>
    </Pressable>
  );
}

// 시안 recap-prototype의 .nav, .body, .mono, .tl, .sub, .btn-primary, .btn-sec 값
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  nav: { height: 44, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, paddingHorizontal: 24, paddingBottom: 34 },
  center: { alignItems: 'center', justifyContent: 'center' },
  introText: { gap: 8, marginBottom: 24 },
  mono: { fontFamily: Fonts.mono, fontSize: 11, lineHeight: 15, letterSpacing: 1.3, color: Colors.textMuted },
  title: { fontFamily: Fonts.sansBold, fontSize: 26, lineHeight: 36, letterSpacing: -0.4, color: Colors.text },
  sub: { fontFamily: Fonts.sans, fontSize: 15, lineHeight: 24, color: Colors.textMuted },
  loadingTitle: { fontFamily: Fonts.sansBold, fontSize: 19, color: Colors.text },
  primary: { height: 56, borderRadius: 28, backgroundColor: Colors.accent, alignItems: 'center', justifyContent: 'center' },
  primaryText: { fontFamily: Fonts.sansBold, fontSize: 17, color: Colors.accentText },
  secondary: { height: 56, borderRadius: 28, borderWidth: 1, borderColor: Colors.borderStrong, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { fontFamily: Fonts.sansBold, fontSize: 16, color: Colors.text },
  linkBtn: { height: 48, alignItems: 'center', justifyContent: 'center' },
  link: { fontFamily: Fonts.sansBold, fontSize: 15, color: Colors.text, textDecorationLine: 'underline' },
  error: { fontFamily: Fonts.sans, fontSize: 13, lineHeight: 20, color: Colors.danger },
});
