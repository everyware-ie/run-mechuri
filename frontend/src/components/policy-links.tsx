import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors, FontSize, Fonts } from '@/constants/theme';

// FRD: docs/specs/frd/public-policy-links.md

const POLICIES = {
  privacy: { title: '개인정보 처리방침', url: 'https://runary.notion.site/privacy' },
  terms: { title: '서비스 이용약관', url: 'https://runary.notion.site/43740e8014f98189bf4bccce841f811b' },
} as const;
export type Policy = keyof typeof POLICIES;

// 두 문서를 잇달아 눌러도 브라우저는 하나만 연다
const browser = { open: false };
async function openPolicy(policy: Policy, onBusy: (busy: boolean) => void) {
  if (browser.open) return;
  const { title, url } = POLICIES[policy];
  browser.open = true;
  onBusy(true);
  try {
    await WebBrowser.openBrowserAsync(url, { dismissButtonStyle: 'close' });
  } catch {
    Alert.alert(`${title}을 열지 못했어요`, '잠시 후 다시 시도해 주세요.', [
      { text: '닫기', style: 'cancel' },
      { text: '다시 시도', onPress: () => { void openPolicy(policy, onBusy); } },
    ]);
  } finally {
    browser.open = false;
    onBusy(false);
  }
}

/** 그 문서의 이름과 여는 함수. 앱 안 브라우저로 열고, 닫으면 보던 화면으로 돌아온다. */
export function usePolicy(policy: Policy) {
  const [busy, setBusy] = useState(false);
  return { title: POLICIES[policy].title, busy, open: () => openPolicy(policy, setBusy) };
}

export function PolicyLink({ policy }: { policy: Policy }) {
  const { title, busy, open } = usePolicy(policy);
  return (
    <Pressable onPress={() => { void open(); }}
      disabled={busy} accessibilityState={{ disabled: busy, busy }}
      accessibilityRole="link" accessibilityLabel={title}
      accessibilityHint="앱 내 브라우저에서 열립니다"
      style={({ pressed }) => [styles.link, pressed && styles.pressed]}>
      <Text style={styles.text}>{title}</Text>
    </Pressable>
  );
}

/** 첫 실행과 로그인의 버튼 아래. 나란히 두고 좁은 화면에서는 다음 줄로 넘긴다. */
export function PolicyLinks() {
  return <View style={styles.row}><PolicyLink policy="privacy" /><PolicyLink policy="terms" /></View>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 8 },
  link: { minHeight: 44, paddingHorizontal: 12, alignSelf: 'center', alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.6 },
  text: { fontFamily: Fonts.sans, fontSize: FontSize.note, color: Colors.textMuted, textDecorationLine: 'underline' },
});
