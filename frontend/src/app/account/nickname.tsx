import { router, useLocalSearchParams } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenHeader } from '@/components/screen-header';
import { ThemedButton } from '@/components/ui';
import { Colors, Fonts } from '@/constants/theme';
import { completeLogin, getPendingToken, getSavedToken, saveNickname, setPendingToken } from '@/lib/account';
import { startBackup } from '@/lib/backup';
import { goAfterLogin } from '@/lib/after-login';
import { goBackOrHome } from '@/lib/navigation';
import {
  lowercaseNickname, nicknameError, nicknameLength, NICKNAME_MAX, NICKNAME_MESSAGES, type NicknameError,
} from '@/lib/nickname';

// 로그인 FRD §4 닉네임. 시안 04a~c(가입), 06(변경).
// current 파라미터가 있으면 내 정보에서 바꾸는 것이고, 없으면 가입 중이다.

export default function NicknameScreen() {
  const { current } = useLocalSearchParams<{ current?: string }>();
  const signup = !current;
  const [value, setValue] = useState('');
  const [serverError, setServerError] = useState<NicknameError | null>(null);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const mounted = useRef(true);
  const latest = useRef('');
  useEffect(() => () => { mounted.current = false; }, []);

  // 가입 중 닫기: 가입 미완료로 남기고 로그인 수단 선택으로 돌아간다(로그인 FRD §4)
  const closeSignup = () => { setPendingToken(null); router.replace('/account/login'); };

  const localError = value.trim() ? nicknameError(value) : null;
  const error = localError ?? serverError;
  const unchanged = value.trim() === current;
  const canSubmit = !!value.trim() && !error && !unchanged && !saving;

  const submit = async () => {
    if (busy.current || !canSubmit) return;
    busy.current = true; setSaving(true);
    try {
      const token = signup ? getPendingToken() : await getSavedToken();
      if (!token) { if (signup) closeSignup(); else goBackOrHome(); return; }
      const submitted = value;
      const result = await saveNickname(token, submitted);
      // 기다리는 동안 화면을 닫았다면 가입을 끝내지 않는다
      if (!mounted.current) return;
      if ('error' in result) {
        // 기다리는 동안 글자를 고쳤다면 이전 값의 오류를 띄우지 않는다
        if (latest.current === submitted) setServerError(result.error);
        return;
      }
      if (!signup) { goBackOrHome(); return; }
      // 가입은 닉네임까지 저장해야 끝난다. 그 전에 닫기·뒤로 스와이프·앱 종료로 나가면 로그인하지 않은 상태로 남는다(§4, §3-2 흐름)
      await completeLogin(token);
      void startBackup();
      await goAfterLogin();
    } catch (e) {
      console.warn('[account] nickname save failed', e);
      if (mounted.current) Alert.alert('닉네임을 저장하지 못했어요. 다시 시도해 주세요.', undefined, [
        { text: '닫기', style: 'cancel' },
        { text: '다시 시도', onPress: () => { void submit(); } },
      ]);
    } finally {
      busy.current = false; setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      {signup ? (
        <View style={styles.nav}>
          <Pressable onPress={closeSignup} hitSlop={8} accessibilityRole="button" accessibilityLabel="닫기" style={styles.iconButton}>
            <SymbolView name="xmark" size={18} tintColor={Colors.text} />
          </Pressable>
        </View>
      ) : (
        <ScreenHeader title="닉네임 변경" />
      )}
      {/* 글자를 크게 쓰거나 화면이 낮으면 입력칸과 완료가 키보드에 가려져서 스크롤되게 둔다 */}
      <KeyboardAvoidingView behavior="padding" style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" alwaysBounceVertical={false}>
        {signup && (
          <>
            <Text style={styles.mono}>SIGN UP · NICKNAME</Text>
            <Text style={styles.h1}>닉네임을 정해 주세요</Text>
            <Text style={styles.sub}>함께하는 친구에게 보이는 이름이에요.{'\n'}나중에 내 정보에서 바꿀 수 있어요.</Text>
          </>
        )}
        <View style={[styles.fieldBlock, signup && { marginTop: 32 }]}>
          <Text style={styles.label}>닉네임</Text>
          <View style={[styles.field, error ? styles.fieldError : styles.fieldFocus]}>
            <TextInput
              value={value}
              onChangeText={(text) => { const next = lowercaseNickname(text); latest.current = next; setValue(next); setServerError(null); }}
              autoFocus
              autoCapitalize="none"
              autoCorrect={false}
              spellCheck={false}
              returnKeyType="done"
              onSubmitEditing={() => { void submit(); }}
              placeholder={current}
              placeholderTextColor={Colors.textMuted}
              accessibilityLabel="닉네임"
              style={styles.input}
            />
            <Text style={[styles.count, localError === 'INVALID_LENGTH' && styles.countError]}>
              {nicknameLength(value)}/{NICKNAME_MAX}
            </Text>
          </View>
          {error ? (
            <View style={styles.errorRow} accessibilityLiveRegion="polite">
              <SymbolView name="exclamationmark.circle" size={14} tintColor={Colors.accent} />
              <Text style={styles.errorText}>{NICKNAME_MESSAGES[error]}</Text>
            </View>
          ) : (
            <Text style={styles.hint}>2~10자, 한글·영문 소문자·숫자</Text>
          )}
        </View>
        {!signup && (
          <View style={styles.nowRow}>
            <Text style={styles.nowLabel}>NOW</Text>
            <Text style={styles.hint}>{current}</Text>
          </View>
        )}
        <View style={{ flexGrow: 1, minHeight: 16 }} />
        <ThemedButton title="완료" disabled={!canSubmit} onPress={() => { void submit(); }} />
      </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.bg },
  nav: { height: 44, paddingHorizontal: 8, justifyContent: 'center' },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  body: { flexGrow: 1, paddingHorizontal: 24, paddingBottom: 16 },
  mono: { marginTop: 20, fontFamily: Fonts.mono, fontSize: 11, letterSpacing: 1.3, color: Colors.textMuted },
  h1: { marginTop: 10, fontFamily: Fonts.sansBold, fontSize: 26, lineHeight: 35, color: Colors.text },
  sub: { marginTop: 6, fontFamily: Fonts.sans, fontSize: 15, lineHeight: 24, color: Colors.textMuted },
  fieldBlock: { marginTop: 28, gap: 8 },
  label: { fontFamily: Fonts.sansBold, fontSize: 13, color: Colors.textMuted },
  field: {
    height: 56, borderRadius: 14, backgroundColor: Colors.bgCard, paddingHorizontal: 16,
    flexDirection: 'row', alignItems: 'center', gap: 10,
  },
  fieldFocus: { borderWidth: 1.5, borderColor: Colors.text },
  fieldError: { borderWidth: 1.5, borderColor: Colors.accent },
  input: { flex: 1, fontFamily: Fonts.sans, fontSize: 17, color: Colors.text },
  count: { fontFamily: Fonts.mono, fontSize: 13, color: Colors.textMuted },
  countError: { color: Colors.accent },
  hint: { fontFamily: Fonts.sans, fontSize: 13, lineHeight: 20, color: Colors.textMuted },
  errorRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  errorText: { fontFamily: Fonts.sansBold, fontSize: 13, lineHeight: 20, color: Colors.accent },
  nowRow: { marginTop: 20, flexDirection: 'row', gap: 8, alignItems: 'center' },
  nowLabel: { fontFamily: Fonts.mono, fontSize: 11, letterSpacing: 0.9, color: Colors.textMuted },
});
