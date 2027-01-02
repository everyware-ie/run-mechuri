import { Tabs, useFocusEffect, usePathname } from 'expo-router';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { HomeToast } from '@/components/home-toast';
import { RunariesIcon } from '@/components/runaries-icon';
import { RunningQuailIcon } from '@/components/running-quail-icon';
import { StartupLoading } from '@/components/startup-loading';
import { TabIcon } from '@/components/tab-icons';
import type { ToastContent } from '@/components/toast';
import { Colors, FontSize, Fonts } from '@/constants/theme';
import { useHomeGate } from '@/hooks/use-home-gate';
import { accountEnabled } from '@/lib/account';
import { onBoardChange } from '@/lib/board-changes';
import { runStatus } from '@/lib/tracking-display';
import { HomeTabsContext, TAB_BAR_HEIGHT, type HomeRunStatus } from '@/state/home-tabs';
import { MyBoardsProvider, useHasNewCheers } from '@/state/my-boards';
import { Tracking, trackingEnabled } from '../../modules/run-tracking/src/RunTracking';

// FRD: home-running-tabs §2 탭 구성, §3 러닝 진입과 전환

/** 진행 중인 러닝이나 안 본 응원이 있으면 아이콘 옆에 작은 점을 찍는다. */
function Dotted({ on, children }: { on: boolean; children: ReactNode }) {
  return <View>{children}{on ? <View style={styles.dot} /> : null}</View>;
}

export function HomeTabs() {
  const pathname = usePathname();
  const runSelected = pathname === '/internal-run';
  const ready = useHomeGate(!runSelected);
  return <MyBoardsProvider ready={ready} tab={pathname}>
    <TabScreens ready={ready} pathname={pathname} runSelected={runSelected} />
  </MyBoardsProvider>;
}

function TabScreens({ ready, pathname, runSelected }: { ready: boolean; pathname: string; runSelected: boolean }) {
  const insets = useSafeAreaInsets();
  const newCheers = useHasNewCheers();
  const runSelectedRef = useRef(runSelected);
  useLayoutEffect(() => { runSelectedRef.current = runSelected; }, [runSelected]);
  // Unknown state keeps the run screen full size until its first native reply.
  const [status, setStatus] = useState<HomeRunStatus | undefined>(undefined);
  const reportRunStatus = useCallback((next: HomeRunStatus) => {
    if (runSelectedRef.current) setStatus(next);
  }, []);
  const [selecting, setSelecting] = useState(false);
  // 삭제 토스트의 key는 양수라 겹치지 않게 음수로 센다
  const [notice, setNotice] = useState<ToastContent | null>(null);
  const noticeKey = useRef(0);
  const notify = useCallback((content: Omit<ToastContent, 'key'>) => setNotice({ ...content, key: --noticeKey.current }), []);
  const context = useMemo(() => ({ reportRunStatus, setSelecting, notify }), [reportRunStatus, notify]);
  // 모인 화면에서 나가고 돌아왔다
  useEffect(() => onBoardChange((change) => {
    if (change.type === 'left') notify({ title: '러너리즈에서 나감', icon: 'none' });
  }), [notify]);

  useFocusEffect(useCallback(() => {
    if (!trackingEnabled || runSelected) return;
    let alive = true, epoch = 0, request = 0;
    const update = async () => {
      if (!alive || AppState.currentState !== 'active') return;
      const current = ++request, generation = epoch;
      try {
        const snapshot = await Tracking!.state();
        if (alive && generation === epoch && current === request && AppState.currentState === 'active') setStatus(snapshot.summary?.status ?? null);
      } catch { /* Keep the last known state and retry in the foreground. */ }
    };
    void update();
    const timer = setInterval(update, 5000);
    const subscription = AppState.addEventListener('change', value => { epoch++; if (value === 'active') void update(); });
    return () => { alive = false; clearInterval(timer); subscription.remove(); };
  }, [runSelected]));

  const active = status != null && status !== 'completed';
  const label = active ? runStatus[status] : '러닝';
  // 측정하는 동안에는 종료와 일시정지 버튼에 자리를 주려고 숨긴다
  const visible = !selecting && (runSelected ? status === null : ready);
  return <HomeTabsContext.Provider value={context}>
    <Tabs initialRouteName="index" backBehavior="initialRoute" screenOptions={{
      headerShown: false,
      lazy: true,
      sceneStyle: { backgroundColor: Colors.bg },
      tabBarStyle: [styles.bar, { height: TAB_BAR_HEIGHT + insets.bottom, display: visible ? 'flex' : 'none' }],
      tabBarActiveTintColor: Colors.accent,
      tabBarInactiveTintColor: Colors.textMuted,
      tabBarLabelPosition: 'below-icon',
      tabBarLabelStyle: styles.label,
      // tabBarItemStyle은 쓰지 않는다. href를 준 탭에서는 expo-router가 지워서 탭마다 높이가 어긋난다
      animation: 'none',
    }}>
      <Tabs.Screen name="index" options={{ title: '홈', tabBarAccessibilityLabel: '홈', tabBarIcon: ({ color, focused }) => <TabIcon name="house" color={String(color)} filled={focused} /> }} />
      <Tabs.Screen name="internal-run" options={{ title: '러닝', href: trackingEnabled ? '/internal-run' : null, tabBarLabel: label, tabBarAccessibilityLabel: active ? `러닝, ${label}` : '러닝', tabBarIcon: ({ color, focused }) => <Dotted on={active}><RunningQuailIcon color={String(color)} filled={focused} /></Dotted> }} />
      <Tabs.Screen name="runaries" options={{ title: '러너리즈', href: accountEnabled ? '/runaries' : null, tabBarAccessibilityLabel: newCheers ? '러너리즈, 새 응원 있음' : '러너리즈', tabBarIcon: ({ color, focused }) => <Dotted on={newCheers}><RunariesIcon color={String(color)} filled={focused} /></Dotted> }} />
      <Tabs.Screen name="diary" options={{ title: '다이어리', href: trackingEnabled ? '/diary' : null, tabBarAccessibilityLabel: '다이어리', tabBarIcon: ({ color, focused }) => <TabIcon name="calendar" color={String(color)} filled={focused} /> }} />
      <Tabs.Screen name="me" options={{ title: '내 정보', tabBarAccessibilityLabel: '내 정보', tabBarIcon: ({ color, focused }) => <TabIcon name="person" color={String(color)} filled={focused} /> }} />
    </Tabs>
    <HomeToast ready={ready} visible={pathname === '/' || pathname === '/runaries'} notice={notice}
      onHideNotice={(key) => setNotice((now) => (now?.key === key ? null : now))} />
    {/* 확인하는 동안 홈의 내용이 잠깐 비쳤다 사라지지 않게 덮는다 */}
    {!ready && !runSelected ? <View style={StyleSheet.absoluteFill}><StartupLoading /></View> : null}
  </HomeTabsContext.Provider>;
}

const styles = StyleSheet.create({
  bar: { backgroundColor: Colors.bg, borderTopWidth: 1, borderTopColor: Colors.border, paddingTop: 5 },
  label: { fontFamily: Fonts.sans, fontSize: FontSize.badge, marginBottom: 2 },
  dot: { position: 'absolute', top: -1, right: -5, width: 6, height: 6, borderRadius: 3, backgroundColor: Colors.accent },
});
