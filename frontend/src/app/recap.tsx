import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Path, Svg } from 'react-native-svg';

import { LABEL } from '@/components/recap-card-parts';
import { HealthConsentSheet } from '@/components/health-consent-sheet';
import { RecapCards } from '@/components/recap-cards';
import { RecapRouteMark } from '@/components/recap-route-mark';
import { RecapSourcePick } from '@/components/recap-source-pick';
import { StoryCard, type RecapScene } from '@/components/recap-story';
import { Colors, Fonts } from '@/constants/theme';
import { answerHealthConsent } from '@/lib/backup';
import { getHealthConsent } from '@/lib/health-consent';
import { goBackOrHome } from '@/lib/navigation';
import { buildRecap, groupBySource, RECAP_YEAR, type Recap, type RecapSource } from '@/lib/recap';
import { SAMPLE_RECAP, SAMPLE_RUNS } from '@/lib/recap-sample';
import { recapToken, recordRecapEvent, syncRecapRuns } from '@/lib/recap-sync';

import type { RecapRun } from '../../modules/health-kit-bridge/src/HealthKitBridge.types';
import HealthKitBridge from '../../modules/health-kit-bridge/src/HealthKitBridgeModule';

// PRD: 2026 러닝 리캡 "들어오기까지", "기록이 적거나 읽히지 않을 때". 시안 R2 첫 실행, R3 모으는 중, E1 기록 없음.
// 로그인은 홈 배너에서 확인하고 들어온다(앱 전체 로그인 필수).

type Phase =
  | { name: 'intro' }
  | { name: 'loading' }
  | { name: 'empty' }
  | { name: 'error' }
  | { name: 'pick'; sources: RecapSource[]; token: string | null }
  | { name: 'ready'; recap: Recap; runs: RecapRun[]; sample: boolean; token: string | null };

/** 첫 실행의 완성 예시: 예시 러너의 한 장 요약(카드 7). "예시" 표시는 카드 밖에 붙인다 */
const EXAMPLE: RecapScene = { recap: SAMPLE_RECAP, sample: false, chosen: SAMPLE_RUNS[0], pick: 'longest', single: false, points: null, noRoute: false, showRoute: true };

export default function RecapScreen() {
  const insets = useSafeAreaInsets();
  const [phase, setPhase] = useState<Phase>({ name: 'intro' });
  const [settingsError, setSettingsError] = useState('');
  /** 저장해도 되는지 묻는 창. 답하면 창이 다 내려간 뒤에 만들기 시작한다 */
  const [asking, setAsking] = useState(false);
  const answered = useRef(false);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);

  // FRD §1·§8: 고른 앱의 기록으로만 리캡을 만들고 서버에 올린다
  const finish = useCallback((runs: RecapRun[], token: string | null) => {
    const recap = buildRecap(runs, RECAP_YEAR, new Date());
    if (recap && token) {
      // FRD §8: 만든 때를 남기고 쓴 기록을 뒤에서 올린다. 화면은 기다리지 않는다
      void recordRecapEvent(token, 'CREATED');
      void syncRecapRuns(token, runs);
    }
    setPhase(recap ? { name: 'ready', recap, runs, sample: false, token } : { name: 'empty' });
  }, []);

  const start = useCallback(async () => {
    setPhase({ name: 'loading' });
    try {
      // 공통 규칙 §1-3: 아직 응답하지 않은 항목만 묻는다. 거절해도 조회는 하고, 0건이면 E1로 간다
      const token = await recapToken();
      await HealthKitBridge.requestAuthorization();
      const runs = await HealthKitBridge.getRecapRuns(RECAP_YEAR);
      // 브릿지가 최신순으로 준다. 카드 5 직접 고르기 목록도 그 순서다(묶어도 순서는 그대로)
      // 읽는 사이 화면을 닫았으면 아무것도 올리지 않는다
      if (!alive.current) return;
      const sources = groupBySource(runs);
      // 시안 R3b: 저장한 앱이 둘 이상일 때만 고른다
      if (sources.length > 1) setPhase({ name: 'pick', sources, token });
      else finish(runs, token);
    } catch {
      if (alive.current) setPhase({ name: 'error' });
    }
  }, [finish]);

  // 로그인 FRD §5-0: 러닝 기록을 저장해도 되는지 아직 묻지 않았으면 먼저 묻는다. 올릴 계정이 없으면 묻지 않는다
  const begin = async () => {
    const ask = !!(await recapToken()) && (await getHealthConsent()) === null;
    if (!alive.current) return;
    if (ask) setAsking(true);
    else void start();
  };

  const openSettings = () => {
    setSettingsError('');
    void Linking.openSettings().catch(() => setSettingsError('설정을 열지 못했어요. 아이폰 설정 → 앱 → Runary에서 건강 데이터 접근을 확인해 주세요.'));
  };

  // 1월에 열어도 집계는 12월 31일까지다(FRD §1)
  const now = new Date();
  const today = now.getFullYear() > RECAP_YEAR ? new Date(RECAP_YEAR, 11, 31) : now;
  const range = `${RECAP_YEAR}.01.01 ~ ${String(today.getMonth() + 1).padStart(2, '0')}.${String(today.getDate()).padStart(2, '0')}`;

  if (phase.name === 'pick') {
    return <RecapSourcePick sources={phase.sources} onPick={s => finish(s.runs, phase.token)} onClose={goBackOrHome} />;
  }

  if (phase.name === 'ready') {
    return <RecapCards recap={phase.recap} runs={phase.runs} sample={phase.sample} token={phase.token} onClose={goBackOrHome} />;
  }

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.nav}>
        <Pressable onPress={goBackOrHome} hitSlop={8} accessibilityRole="button" accessibilityLabel="닫기" style={styles.iconBtn}>
          <SymbolView name="xmark" size={18} tintColor={Colors.text} />
        </Pressable>
      </View>

      {phase.name === 'intro' && (
        <View style={[styles.body, { paddingBottom: insets.bottom + 34 }]}>
          <View style={styles.example}>
            <View style={styles.exampleFrame}>
              <StoryCard scene={EXAMPLE} card="summary" index={6} total={7} width={210} />
            </View>
            <Text style={styles.exampleTag}>예시</Text>
          </View>
          <View style={styles.introText}>
            <Text style={styles.mono}>{RECAP_YEAR} RUNNING RECAP</Text>
            <Text style={styles.title}>{RECAP_YEAR} 러닝 리캡</Text>
            <Text style={styles.sub}>2026년 Apple 건강에 저장된 달리기로 만들어요</Text>
          </View>
          <View style={{ flex: 1 }} />
          <PrimaryButton title="내 러닝 리캡 만들기" onPress={() => { void begin(); }} />
        </View>
      )}

      <HealthConsentSheet visible={asking} onClose={() => setAsking(false)}
        onAnswer={async (yes) => { await answerHealthConsent(yes); answered.current = true; setAsking(false); }}
        onDismissed={() => { if (answered.current) { answered.current = false; void start(); } }} />

      {phase.name === 'loading' && (
        <View style={[styles.body, styles.center, { gap: 28 }]}>
          <RecapRouteMark size={200} drawing />
          <View style={{ alignItems: 'center', gap: 8 }}>
            <Text style={styles.loadingTitle}>2026년 달린 날을 모으고 있어요</Text>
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
              <Text style={styles.title}>2026년에 읽을 수 있는 러닝 기록이 없어요.</Text>
              <Text style={styles.sub}>건강 앱에 달리기 기록이 있는지, Runary가 운동 기록을 읽을 수 있게 허용했는지 확인해 주세요.</Text>
              <View style={{ height: 30 }} />
              <SecondaryButton title="건강 앱 접근 설정 확인" onPress={openSettings} />
              {!!settingsError && <Text style={styles.error}>{settingsError}</Text>}
              {/* 설정에서 권한을 켜고 돌아와 다시 읽는다 */}
              <SecondaryButton title="다시 불러오기" onPress={() => { void start(); }} />
            </>
          ) : (
            <>
              <Text style={styles.title}>기록을 읽지 못했어요.</Text>
              <Text style={styles.sub}>잠시 뒤 다시 시도해 주세요.</Text>
              <View style={{ height: 30 }} />
              <SecondaryButton title="다시 시도" onPress={() => { void start(); }} />
            </>
          )}
          <Pressable onPress={() => setPhase({ name: 'ready', recap: SAMPLE_RECAP, runs: SAMPLE_RUNS, sample: true, token: null })} accessibilityRole="button" style={styles.linkBtn}>
            <Text style={styles.link}>예시 리캡 보기</Text>
          </Pressable>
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
  introText: { gap: 8, marginTop: 26 },
  example: { alignSelf: 'center', marginTop: 6 },
  exampleFrame: { borderRadius: 15, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(237,241,245,0.1)' },
  exampleTag: {
    position: 'absolute', top: 10, right: 10, fontFamily: Fonts.sansBold, fontSize: 11, color: Colors.text, overflow: 'hidden',
    backgroundColor: 'rgba(11,13,16,0.85)', paddingHorizontal: 8, paddingVertical: 5, borderRadius: 6, borderWidth: 1, borderColor: Colors.borderStrong,
  },
  mono: { fontFamily: LABEL, fontSize: 11, lineHeight: 15, letterSpacing: 1.3, color: Colors.textMuted },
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
