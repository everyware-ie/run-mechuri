import Constants from 'expo-constants';
import * as ImagePicker from 'expo-image-picker';
import * as MediaLibrary from 'expo-media-library';
import { router, useFocusEffect } from 'expo-router';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useCallback, useState, type ReactNode } from 'react';
import { Alert, Linking, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { HealthConsentSheet } from '@/components/health-consent-sheet';
import { usePolicy } from '@/components/policy-links';
import { RunningQuailIcon } from '@/components/running-quail-icon';
import { TabTitle } from '@/components/tab-title';
import { Colors, FontSize, Fonts, Radius } from '@/constants/theme';
import { useOnShow } from '@/hooks/use-on-show';
import { accountEnabled, fetchMe, forgetSession, type Me } from '@/lib/account';
import { answerHealthConsent, stopBackup, useBackupState } from '@/lib/backup';
import { getHealthConsent } from '@/lib/health-consent';
import { backupLine, permissionLine } from '@/lib/me';
import { goToLogin } from '@/lib/navigation';
import { leaveDeletes } from '@/lib/pending-delete';
import { allowPush, forgetPush, pushStatus } from '@/lib/push';
import { readAppPermissions } from '@/lib/tracking-permissions';
import { useBoards } from '@/state/my-boards';
import { Tracking, trackingEnabled, type TrackingState } from '../../../modules/run-tracking/src/RunTracking';

// FRD: account-login §2-1 내 정보 화면

const LOGIN_LABEL = { APPLE: 'Apple로 로그인', KAKAO: '카카오로 로그인' } as const;

export default function MeScreen() {
  const insets = useSafeAreaInsets();
  const { token } = useBoards();
  const loggedIn = accountEnabled && !!token;
  const [me, setMe] = useState<Me | null>(null);
  const [failed, setFailed] = useState(false);
  const backup = useBackupState();
  /** 러닝 기록을 계정에 저장하는지(§5-0). 아직 읽지 않았으면 null */
  const [saving, setSaving] = useState<boolean | null>(null);
  const [asking, setAsking] = useState(false);
  const [run, setRun] = useState<TrackingState | null>(null);
  const [changing, setChanging] = useState(false);
  const [permission, setPermission] = useState('');
  const [push, setPush] = useState<Awaited<ReturnType<typeof pushStatus>>>(null);
  const privacy = usePolicy('privacy');
  const terms = usePolicy('terms');

  const load = useCallback(async (alive: () => boolean) => {
    if (!accountEnabled || !token) return;
    try {
      const found = await fetchMe(token);
      if (!alive()) return;
      setFailed(false);
      if (found?.nickname) { setMe(found); return; }
      await forgetSession();
      router.replace('/account/login');
    } catch (e) {
      console.warn('[me] load failed', e);
      if (alive()) setFailed(true);
    }
  }, [token]);
  useFocusEffect(useCallback(() => {
    let active = true;
    void load(() => active);
    void getHealthConsent().then((answer) => { if (active) setSaving(answer === 'yes'); });
    return () => { active = false; };
  }, [load]));

  // iOS 설정이나 다른 앱에 다녀오면 권한과 알림을 새로 확인한다
  useOnShow(useCallback(() => {
    let active = true;
    void pushStatus().then((value) => { if (active) setPush(value); });
    if (Tracking) {
      void readAppPermissions([Tracking.state(), ImagePicker.getCameraPermissionsAsync(), MediaLibrary.getPermissionsAsync(true)])
        .then(({ items }) => { if (active) setPermission(permissionLine(items)); }, () => {});
    }
    return () => { active = false; };
  }, []));
  // 워치에서 러닝을 시작하거나 끝내면 두 스위치를 잠그고 푼다
  useFocusEffect(useCallback(() => {
    if (!trackingEnabled) return;
    let active = true;
    const read = () => { Tracking!.state().then((value) => { if (active) setRun(value); }, () => {}); };
    read();
    const timer = setInterval(read, 3000);
    return () => { active = false; clearInterval(timer); };
  }, []));

  const answer = async (yes: boolean) => { await answerHealthConsent(yes); setSaving(yes); setAsking(false); };
  // 끄는 것은 바로, 켜는 것은 무엇을 저장하는지 보고 동의한 뒤에 바꾼다
  const toggleSaving = (on: boolean) => {
    if (on) setAsking(true);
    else answer(false).catch(() => Alert.alert('바꾸지 못했어요', '다시 눌러 주세요.'));
  };
  const change = async (work: () => Promise<unknown>) => {
    setChanging(true);
    try { await work(); } catch (e) { Alert.alert('바꾸지 못했어요', e instanceof Error ? e.message : '다시 눌러 주세요.'); }
    const now = await Tracking!.state().catch(() => null);
    if (now) setRun(now);
    setChanging(false);
  };
  const locked = !!run?.summary;

  const openPush = async () => {
    // iOS 설정에는 한 번 묻기 전까지 알림 항목이 없다
    if (push === 'ask') { await allowPush(); setPush(await pushStatus()); return; }
    await Linking.openURL('app-settings:notifications').catch(() => Linking.openSettings());
  };
  const confirmLogout = () => {
    const lines = [
      backup.remaining > 0 ? `아직 백업되지 않은 러닝 기록 ${backup.remaining}건이 있어요. 로그아웃하면 백업되지 않아요.` : null,
      '이 기기의 기록은 그대로 남아요.',
    ].filter(Boolean).join('\n\n');
    Alert.alert('로그아웃할까요?', lines, [
      { text: '취소', style: 'cancel' },
      { text: '로그아웃', style: 'destructive', onPress: () => { void (async () => {
        await stopBackup();
        await leaveDeletes();
        // 합동 그리기 FRD §16. 로그아웃한 기기로는 알림을 보내지 않는다
        await forgetPush();
        await forgetSession();
        goToLogin();
      })(); } },
    ]);
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <TabTitle title="내 정보" />

        {accountEnabled && (token === null ? (
          <Pressable onPress={() => router.push('/account/login')} accessibilityRole="button" style={({ pressed }) => [styles.card, styles.profile, pressed && styles.pressed]}>
            <View style={styles.avatar}><RunningQuailIcon size={30} color={Colors.accentSoftText} /></View>
            <Text style={[styles.name, { flex: 1 }]}>로그인</Text>
            <Chevron />
          </Pressable>
        ) : failed && !me ? (
          <View style={[styles.card, styles.profile]} accessibilityRole="alert">
            <Text lineBreakStrategyIOS="hangul-word" style={[styles.sub, { flex: 1 }]}>계정 정보를 불러오지 못했어요</Text>
            <Pressable onPress={() => { setFailed(false); void load(() => true); }} accessibilityRole="button" style={styles.retry}><Text style={styles.retryText}>다시 시도</Text></Pressable>
          </View>
        ) : (
          <Pressable disabled={!me} onPress={() => { if (me) router.push({ pathname: '/account/nickname', params: { current: me.nickname ?? '' } }); }}
            accessibilityRole="button" accessibilityLabel={me ? `${me.nickname}, ${LOGIN_LABEL[me.provider]}` : '계정 불러오는 중'} accessibilityHint="닉네임을 바꿔요"
            style={({ pressed }) => [styles.card, styles.profile, pressed && styles.pressed]}>
            <View style={styles.avatar}><RunningQuailIcon size={30} color={Colors.accentSoftText} /></View>
            <View style={styles.texts}>
              <Text numberOfLines={1} style={styles.name}>{me?.nickname ?? ' '}</Text>
              <Text style={styles.sub}>{me ? LOGIN_LABEL[me.provider] : ' '}</Text>
            </View>
            {me && <Chevron />}
          </Pressable>
        ))}

        {(loggedIn || trackingEnabled) && (
          <Group title="러닝 기록">
            {loggedIn && (
              <Row symbol="icloud" title="계정에 저장" sub={saving === null ? ' ' : backupLine(saving, backup)}>
                <Switch style={styles.switch} accessibilityLabel="계정에 저장" value={!!saving} disabled={saving === null} trackColor={TRACK} onValueChange={toggleSaving} />
              </Row>
            )}
            {trackingEnabled && (
              <Row symbol="applewatch" title="워치 운동 연동" sub="심박을 재고 워치에 화면을 보여 줘요" dim={locked} line={loggedIn}>
                <Switch style={styles.switch} accessibilityLabel="워치 운동 연동" value={!!run?.watchWorkoutEnabled} disabled={!run || locked || changing || !Tracking!.setWatchWorkoutEnabled}
                  trackColor={TRACK} onValueChange={(value) => { void change(() => Tracking!.setWatchWorkoutEnabled!(value)); }} />
              </Row>
            )}
            {trackingEnabled && (
              <Row symbol="heart" title="건강 앱 자동 저장" sub="완료한 러닝을 건강 앱에 저장해요" dim={locked} line>
                <Switch style={styles.switch} accessibilityLabel="건강 앱 자동 저장" value={!!run?.healthExportEnabled} disabled={!run || locked || changing || !Tracking!.setHealthExportEnabled}
                  trackColor={TRACK} onValueChange={(value) => { void change(() => Tracking!.setHealthExportEnabled!(value)); }} />
              </Row>
            )}
          </Group>
        )}

        <Group title="앱 설정">
          <Row symbol="lock" title="권한" value={permission} onPress={() => { if (trackingEnabled) router.push('/app-permissions'); else void Linking.openSettings(); }} />
          {accountEnabled && push !== null && <Row symbol="bell" title="알림" value={push === 'on' ? '켜짐' : '꺼짐'} onPress={() => { void openPush(); }} line />}
        </Group>

        <Group title="안내">
          <Row symbol="doc.text" title={privacy.title} onPress={() => { void privacy.open(); }} />
          <Row symbol="doc.text" title={terms.title} onPress={() => { void terms.open(); }} line />
        </Group>

        <View style={styles.footer}>
          {loggedIn && <Pressable onPress={confirmLogout} accessibilityRole="button" style={styles.footButton}><Text style={styles.footText}>로그아웃</Text></Pressable>}
          {loggedIn && me && (
            <Pressable onPress={() => router.push({ pathname: '/account/withdraw', params: { provider: me.provider } })} accessibilityRole="button" style={styles.footButton}>
              <Text style={styles.footText}>탈퇴</Text>
            </Pressable>
          )}
          <Text style={[styles.footText, styles.version]}>버전 {Constants.expoConfig?.version}</Text>
        </View>
      </ScrollView>
      <HealthConsentSheet visible={asking} onAnswer={answer} onClose={() => setAsking(false)} />
    </View>
  );
}

const TRACK = { true: Colors.accent };

function Chevron() {
  return <SymbolView name="chevron.right" size={15} weight="semibold" tintColor={Colors.textMuted} />;
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.group}>
      <Text accessibilityRole="header" style={styles.groupTitle}>{title}</Text>
      <View style={styles.card}>{children}</View>
    </View>
  );
}

function Row({ symbol, title, sub, value, line, dim, onPress, children }: {
  symbol: SymbolViewProps['name']; title: string; sub?: string; value?: string; line?: boolean; dim?: boolean; onPress?: () => void; children?: ReactNode;
}) {
  const body = (
    <>
      <View style={styles.symbol}><SymbolView name={symbol} size={21} tintColor={Colors.textMuted} /></View>
      <View style={styles.texts}>
        <Text style={styles.title}>{title}</Text>
        {sub !== undefined && <Text lineBreakStrategyIOS="hangul-word" style={styles.sub}>{sub}</Text>}
      </View>
      {value ? <Text style={styles.value}>{value}</Text> : null}
      {children}
      {onPress && <Chevron />}
    </>
  );
  const style = [styles.row, sub !== undefined && { minHeight: 64 }, line && styles.line, dim && { opacity: 0.45 }];
  if (!onPress) return <View style={style}>{body}</View>;
  return <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={value ? `${title}, ${value}` : title} style={({ pressed }) => [...style, pressed && styles.pressed]}>{body}</Pressable>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  body: { flexGrow: 1, paddingHorizontal: 16, paddingBottom: 16, gap: 14 },
  pressed: { opacity: 0.6 },
  card: { borderRadius: Radius.card, backgroundColor: Colors.bgCard, paddingHorizontal: 16 },
  profile: { minHeight: 78, flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12 },
  avatar: { width: 50, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.accentSoft },
  texts: { flex: 1, gap: 2 },
  name: { fontFamily: Fonts.sansBold, fontSize: FontSize.name, lineHeight: 25, color: Colors.text },
  sub: { fontFamily: Fonts.sans, fontSize: FontSize.note, lineHeight: 20, color: Colors.textMuted },
  retry: { minHeight: 44, justifyContent: 'center' },
  retryText: { fontFamily: Fonts.sansBold, fontSize: FontSize.body, color: Colors.accentSoftText },
  group: { gap: 8 },
  groupTitle: { fontFamily: Fonts.sansBold, fontSize: FontSize.note, color: Colors.textMuted, paddingLeft: 4 },
  row: { minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  line: { borderTopWidth: 1, borderTopColor: Colors.border },
  symbol: { width: 24, alignItems: 'center' },
  // Switch는 스스로 위에 붙는다
  switch: { alignSelf: 'center' },
  title: { fontFamily: Fonts.sans, fontSize: FontSize.body, lineHeight: 23, color: Colors.text },
  value: { fontFamily: Fonts.sans, fontSize: FontSize.body, color: Colors.textMuted },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 'auto', marginHorizontal: -8 },
  footButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 },
  footText: { fontFamily: Fonts.sans, fontSize: FontSize.note, color: Colors.textMuted },
  version: { marginLeft: 'auto', paddingHorizontal: 12 },
});
