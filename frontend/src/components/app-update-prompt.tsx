import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors, Fonts } from '@/constants/theme';
import { decideUpdate, fetchStoreInfo, keepRequired, runBlocksPrompt, type UpdateDecision } from '@/lib/app-update';
import { useUpdatePromptHeld } from '@/state/update-prompt-hold';
import { Tracking, trackingEnabled } from '../../modules/run-tracking/src/RunTracking';

// FRD: app-update §1 확인하는 때, §5 선택 업데이트, §6 필수 업데이트, §7 문구
// 루트 레이아웃에 한 번 둔다. 앱을 켤 때와 다시 열 때 App Store 버전을 보고 안내 창을 띄운다.
//
// RN Modal을 쓰지 않고 화면 맨 위를 덮는다. RN Modal은 루트 뷰 컨트롤러에서 띄우는데, 다른 시트(Modal)가
// 열려 있으면 iOS가 거절하고 RN은 다시 시도하지 않는다. 덮는 방식은 열린 시트 아래에 있다가 시트가 닫히면 앱을 가린다.

const LATER_KEY = 'appUpdate.laterAt';
/** 첫 실행의 스플래시 애니메이션 위로 바로 뜨지 않게 조금 기다린다 */
const FIRST_CHECK_DELAY_MS = 1500;
/** 러닝이 진행 중이면 이 간격으로 다시 본다 (§4 띄우지 않을 때) */
const RUN_POLL_MS = 5000;

/** App Store가 비교하는 네이티브 버전(CFBundleShortVersionString). 측정 모듈이 없으면 앱 설정 버전 */
const currentVersion = () => Tracking?.appVersion && Tracking.appVersion !== '?' ? Tracking.appVersion : Constants.expoConfig?.version ?? null;

async function readLaterAt(): Promise<number | null> {
  const saved = await AsyncStorage.getItem(LATER_KEY).catch(() => null);
  const value = saved == null ? NaN : Number(saved);
  return Number.isFinite(value) ? value : null;
}

/** 러닝 때문에 안내를 미룰지. 측정 중·저장 중·최근 일시정지만 미룬다 */
async function runHoldsPrompt(): Promise<boolean> {
  if (!trackingEnabled || !Tracking) return false;
  try { return runBlocksPrompt((await Tracking.state()).summary, Date.now() / 1000); } catch { return false; }
}

/** enabled: 개발 빌드와 iOS가 아닌 곳에서는 확인하지 않는다. 테스트에서는 켜서 쓴다 */
export function AppUpdatePrompt({ enabled = !__DEV__ && Platform.OS === 'ios' }: { enabled?: boolean }) {
  const [decision, setDecision] = useState<UpdateDecision | null>(null);
  const [runActive, setRunActive] = useState(false);
  const held = useUpdatePromptHeld();
  const checking = useRef(false);
  // 조회하는 동안 "나중에"나 "지금 업데이트"를 누르면 늘어난다. 그 조회 결과는 버린다
  const dismissals = useRef(0);
  const decisionRef = useRef<UpdateDecision | null>(null);
  const titleRef = useRef<Text>(null);

  useEffect(() => { decisionRef.current = decision; }, [decision]);

  const check = useCallback(async () => {
    if (checking.current) return;
    checking.current = true;
    const generation = dismissals.current;
    try {
      const now = Date.now();
      const [store, laterAt] = await Promise.all([fetchStoreInfo(fetch, now), readLaterAt()]);
      // 조회에 실패하면 지금 떠 있는 안내를 그대로 둔다. 필수 안내가 오프라인에서 풀리지 않게 하려는 것
      if (!store) return;
      const current = currentVersion();
      const next = keepRequired(decisionRef.current, decideUpdate({ current, store, deviceOs: Platform.Version, laterAt, now }), current);
      // 러닝 상태를 먼저 알아야 러닝 중에 안내 창이 잠깐 비치지 않는다
      const active = next ? await runHoldsPrompt() : false;
      if (generation !== dismissals.current) return;
      setRunActive(active);
      setDecision(next);
    } finally {
      checking.current = false;
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const first = setTimeout(() => void check(), FIRST_CHECK_DELAY_MS);
    const subscription = AppState.addEventListener('change', status => { if (status === 'active') void check(); });
    return () => { clearTimeout(first); subscription.remove(); };
  }, [check, enabled]);

  // 안내할 것이 생겼을 때만 러닝 상태를 본다. 러닝이 끝나고 저장되면 띄운다
  useEffect(() => {
    if (!decision) return;
    let alive = true;
    const update = async () => {
      if (AppState.currentState !== 'active') return;
      const active = await runHoldsPrompt();
      if (alive) setRunActive(active);
    };
    void update();
    const timer = setInterval(() => void update(), RUN_POLL_MS);
    return () => { alive = false; clearInterval(timer); };
  }, [decision]);

  const remindLater = useCallback(() => {
    dismissals.current += 1;
    void AsyncStorage.setItem(LATER_KEY, String(Date.now())).catch(() => {});
    setDecision(null);
  }, []);

  const openStore = useCallback(() => {
    if (!decision) return;
    void Linking.openURL(decision.url).catch(() => {});
    // 선택은 창을 닫고, App Store에서 업데이트하지 않고 돌아와도 3일 동안 다시 띄우지 않는다.
    // 필수는 창을 닫지 않는다 (§6 필수 업데이트)
    if (decision.kind === 'optional') remindLater();
  }, [decision, remindLater]);

  const required = decision?.kind === 'required';
  const visible = !!decision && !runActive && !held;

  // 창이 뜨면 VoiceOver가 제목부터 읽게 한다 (§7 문구)
  useEffect(() => {
    if (!visible || !titleRef.current) return;
    try { AccessibilityInfo.sendAccessibilityEvent(titleRef.current, 'focus'); } catch { /* 접근성 초점은 실패해도 안내는 그대로 */ }
  }, [visible, required]);

  if (!visible) return null;
  return <View accessibilityViewIsModal style={styles.backdrop}>
    <View style={styles.card}>
      <View style={styles.icon}><SymbolView name="arrow.down.to.line" size={26} tintColor={Colors.accent} /></View>
      <Text ref={titleRef} accessibilityRole="header" style={styles.title}>{required ? '업데이트가 필요해요' : '새 버전이 나왔어요'}</Text>
      <Text style={styles.body}>{required ? '계속 쓰려면 새 버전으로 업데이트해 주세요.\n기록과 결과물은 그대로 남아요.' : 'App Store에서 새 버전을 받을 수 있어요.'}</Text>
      <View style={styles.actions}>
        <Pressable accessibilityRole="button" onPress={openStore} style={({ pressed }) => [styles.primary, pressed && { opacity: 0.8 }]}>
          <Text style={styles.primaryText}>{required ? '업데이트' : '지금 업데이트'}</Text>
        </Pressable>
        {required ? null : <Pressable accessibilityRole="button" onPress={remindLater} style={({ pressed }) => [styles.secondary, pressed && { opacity: 0.6 }]}>
          <Text style={styles.secondaryText}>나중에</Text>
        </Pressable>}
      </View>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  // 루트에서 Stack 뒤에 두어 모든 화면 위를 덮고, 뒤 화면은 누를 수 없게 한다
  backdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 1000, backgroundColor: 'rgba(4,6,8,0.66)', justifyContent: 'center', paddingHorizontal: 28 },
  card: { backgroundColor: Colors.bgCard, borderRadius: 24, borderWidth: 1, borderColor: Colors.border, paddingTop: 28, paddingHorizontal: 22, paddingBottom: 16, alignItems: 'center', gap: 12 },
  icon: { width: 52, height: 52, borderRadius: 16, backgroundColor: 'rgba(255,90,43,0.14)', alignItems: 'center', justifyContent: 'center' },
  title: { color: Colors.text, fontFamily: Fonts.sansBold, fontSize: 20, textAlign: 'center' },
  body: { color: '#B6BEC7', fontFamily: Fonts.sans, fontSize: 14, lineHeight: 22, textAlign: 'center' },
  actions: { alignSelf: 'stretch', marginTop: 8, gap: 4 },
  primary: { minHeight: 52, borderRadius: 26, backgroundColor: Colors.accent, alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: Colors.accentText, fontFamily: Fonts.sansBold, fontSize: 16 },
  secondary: { minHeight: 46, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { color: Colors.textMuted, fontFamily: Fonts.sans, fontSize: 15 },
});
