import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Circle, Path, Svg } from 'react-native-svg';

import { DISPLAY, LABEL } from '@/components/recap-card-parts';
import { RecapRouteMark } from '@/components/recap-route-mark';
import { Colors, Fonts } from '@/constants/theme';
import { RECAP_YEAR } from '@/lib/recap';
import { formatHms, formatKm, monthDay } from '@/lib/recap-format';
import { goHome } from '@/lib/navigation';
import type { Point } from '@/lib/route-projection';
import { useCreationFlow } from '@/state/creation-flow';

import type { RecapRun } from '../../modules/health-kit-bridge/src/HealthKitBridge.types';
import HealthKitBridge from '../../modules/health-kit-bridge/src/HealthKitBridgeModule';

// 시안 N1 리캡을 다 본 뒤 · 경로 꾸미기로 (2026-12-27 PRD 개정).
// 카드 5에서 고른 날을 기록 선택 없이 바로 배경 선택으로 넘겨 기존 경로 꾸미기 흐름(배경 → 프리셋 → 편집 → 공유)으로 잇는다.
// 리캡 공유는 정지 이미지 그대로이고, 영상은 여기서 넘어간 기존 기능이 만든다.

export function RecapNext({ run, points, onClose }: { run: RecapRun; points: Point[]; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const { setSelectedRun } = useCreationFlow();
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');
  const date = new Date(run.date);
  const day = monthDay(run.date);
  // 닫거나 보관함으로 간 뒤에 늦게 끝난 읽기가 편집 초안을 바꾸고 화면을 열지 않게 한다(기록 선택 화면과 같은 방식)
  const current = useRef(true);
  useEffect(() => () => { current.current = false; }, []);
  const isCurrent = () => current.current;
  const leave = (go: () => void) => () => { current.current = false; go(); };

  const decorate = async () => {
    if (state === 'loading') return;
    setState('loading');
    try {
      // 기록 선택 화면과 같은 방식으로 경로와 지표를 다시 읽어 넘긴다(run-record-selection §5)
      const track = await HealthKitBridge.getRoute(run.id);
      if (!isCurrent()) return;
      // 미리보기 뒤에 경로 읽기 권한이 꺼졌으면 빈 경로를 넘기지 않는다
      if (track.coordinates.length < 2) throw new Error('경로가 없습니다');
      const distance = run.distanceMeters ?? 0;
      await setSelectedRun({
        id: run.id, source: 'healthkit', date: run.date, distanceMeters: distance, durationSeconds: run.durationSeconds,
        averagePaceSecPerKm: distance > 0 ? run.durationSeconds / (distance / 1000) : null, hasRoute: true, ...track.metrics,
      }, track, isCurrent);
      if (!isCurrent()) return;
      setState('idle');
      router.push('/background-selection');
    } catch {
      if (isCurrent()) setState('error');
    }
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.nav}>
        <Pressable onPress={leave(onClose)} hitSlop={8} accessibilityRole="button" accessibilityLabel="닫기" style={styles.iconBtn}>
          <SymbolView name="xmark" size={18} tintColor={Colors.text} />
        </Pressable>
      </View>
      <View style={[styles.body, { paddingBottom: insets.bottom + 34 }]}>
        <Text style={styles.mono}>{RECAP_YEAR} RECAP · 끝</Text>
        <Text style={styles.title}>2026년의 그 길,{'\n'}영상으로도 남겨 볼까요?</Text>
        <Text style={styles.sub}>사진 배경 위에 경로가 빛으로 그려지는 영상을 만들어요.</Text>

        <View style={styles.center}>
          {/* 결과물 영상의 한 장면처럼 보이는 미리보기. 실제 배경은 다음 화면에서 고른다 */}
          <View style={styles.preview}>
            <Svg width={220} height={390} viewBox="0 0 220 390" style={StyleSheet.absoluteFill}>
              <Path d="M0 0h220v390H0z" fill="#121821" />
              <Path d="M0 270c40-10 70-30 110-24s70 22 110 12V390H0z" fill="#0E1319" />
              <Path d="M0 300c50-8 90-4 130 6s60 10 90 4V390H0z" fill="#0A0E13" />
              {[[30, 40], [80, 70], [170, 30], [140, 90], [200, 120]].map(([cx, cy]) => <Circle key={cx} cx={cx} cy={cy} r={1.1} fill={Colors.text} opacity={0.35} />)}
            </Svg>
            <View style={styles.route}><RecapRouteMark size={180} points={points} /></View>
            <View style={styles.stamp}>
              <Text style={styles.km}>{run.distanceMeters ? formatKm(run.distanceMeters) : '—'}<Text style={styles.kmUnit}> km</Text></Text>
              <Text style={[styles.mono, { fontSize: 9, marginTop: 6 }]}>
                {String(date.getMonth() + 1).padStart(2, '0')}.{String(date.getDate()).padStart(2, '0')} · {formatHms(run.durationSeconds)}
              </Text>
            </View>
            <View style={styles.play}><SymbolView name="play.fill" size={11} tintColor={Colors.text} /></View>
          </View>
        </View>

        {state === 'error' && <Text style={styles.error}>경로를 읽지 못했어요. 다시 눌러 주세요.</Text>}
        <Pressable onPress={() => { void decorate(); }} disabled={state === 'loading'} accessibilityRole="button"
          style={({ pressed }) => [styles.primary, (pressed || state === 'loading') && { opacity: 0.85 }]}>
          <Text style={styles.primaryText}>{day} 경로 꾸미기</Text>
        </Pressable>
        <Pressable onPress={leave(goHome)} accessibilityRole="button" style={styles.textBtn}>
          <Text style={styles.textBtnLabel}>보관함으로</Text>
        </Pressable>
      </View>
    </View>
  );
}

// 시안 N1 값
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  nav: { height: 44, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, paddingHorizontal: 24, paddingTop: 8 },
  mono: { fontFamily: LABEL, fontSize: 11, letterSpacing: 1.3, color: Colors.textMuted },
  title: { fontFamily: Fonts.sansBold, fontSize: 26, lineHeight: 36, letterSpacing: -0.4, color: Colors.text, marginTop: 12 },
  sub: { fontFamily: Fonts.sans, fontSize: 15, lineHeight: 24, color: Colors.textMuted, marginTop: 8 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 0 },
  preview: { width: 220, height: 390, borderRadius: 22, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(237,241,245,0.12)' },
  route: { position: 'absolute', left: 0, right: 0, top: 70, alignItems: 'center' },
  stamp: { position: 'absolute', left: 16, bottom: 16 },
  km: { fontFamily: DISPLAY, fontSize: 26, letterSpacing: -1, color: Colors.text },
  kmUnit: { fontSize: 12, letterSpacing: 0, color: Colors.textMuted },
  play: { position: 'absolute', top: 12, right: 12, width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(11,13,16,0.6)', alignItems: 'center', justifyContent: 'center' },
  error: { fontFamily: Fonts.sans, fontSize: 13, color: Colors.danger, textAlign: 'center', marginBottom: 8 },
  primary: { height: 56, borderRadius: 28, backgroundColor: Colors.accent, alignItems: 'center', justifyContent: 'center' },
  primaryText: { fontFamily: Fonts.sansBold, fontSize: 17, color: Colors.accentText },
  textBtn: { height: 48, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  textBtnLabel: { fontFamily: Fonts.sansBold, fontSize: 15, color: Colors.text },
});
