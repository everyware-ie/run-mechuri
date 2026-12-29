import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Colors, Fonts, Radius } from '@/constants/theme';
import type { HealthConsentKind } from '@/lib/health-consent';
import { PrivacyPolicyLink } from './privacy-policy-link';
import { BigButton } from './sheet';

// FRD: docs/specs/frd/account-login.md §5-0 저장 동의. 문구는 그 표를 그대로 쓴다.
const COPY: Record<HealthConsentKind, { title: string; what: string; why: string; note: string }> = {
  records: {
    title: '러닝 기록을\n계정에 저장할까요?',
    what: 'Runary로 측정한 러닝의 시각, 거리, 시간, 페이스, 경로, 심박, 걸음 수, 케이던스',
    why: '내 계정에 러닝 기록 백업. 앱에서 다시 불러오는 기능은 아직 없어요',
    note: '동의하지 않아도 측정과 영상 만들기를 그대로 쓸 수 있어요. 기록은 이 아이폰에만 남아요.',
  },
  recap: {
    title: '건강 앱의 달리기를\n계정에 저장할까요?',
    what: '리캡에 쓴 2026년 달리기의 시각, 거리, 시간, 실내 여부, 경로',
    why: '나중에 리캡을 다시 보여 주는 기능',
    note: '동의하지 않아도 리캡은 똑같이 만들어요.',
  },
};

export function HealthConsent({ kind, onAnswer }: { kind: HealthConsentKind; onAnswer: (yes: boolean) => Promise<void> | void }) {
  const copy = COPY[kind];
  const answered = useRef(false);
  const [failed, setFailed] = useState(false);
  const answer = async (yes: boolean) => {
    if (answered.current) return;
    answered.current = true; setFailed(false);
    try {
      await onAnswer(yes);
    } catch {
      answered.current = false; setFailed(true);
    }
  };
  return (
    <View style={styles.fill}>
      <ScrollView contentContainerStyle={styles.body}>
        <Text accessibilityRole="header" lineBreakStrategyIOS="hangul-word" style={styles.title}>{copy.title}</Text>
        <View style={styles.card}>
          <Row name="저장하는 것" value={copy.what} />
          <Row name="쓰는 곳" value={copy.why} />
          <Row name="보관 기간" value="탈퇴할 때까지" last />
        </View>
        <Text lineBreakStrategyIOS="hangul-word" style={styles.note}>{copy.note} 나중에 내 계정에서 바꿀 수 있어요.</Text>
        <PrivacyPolicyLink />
      </ScrollView>
      <View style={styles.buttons}>
        {failed && <Text style={styles.error} accessibilityLiveRegion="polite">저장하지 못했어요. 다시 눌러 주세요.</Text>}
        <BigButton title="동의할게요" onPress={() => { void answer(true); }} />
        <BigButton title="동의하지 않을게요" tone="gray" onPress={() => { void answer(false); }} />
      </View>
    </View>
  );
}

function Row({ name, value, last }: { name: string; value: string; last?: boolean }) {
  return (
    <View accessible style={[styles.row, !last && styles.divider]}>
      <Text style={styles.name}>{name}</Text>
      <Text lineBreakStrategyIOS="hangul-word" style={styles.value}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  body: { paddingHorizontal: 24, paddingTop: 20, paddingBottom: 16, gap: 20 },
  title: { fontFamily: Fonts.sansBold, fontSize: 26, lineHeight: 36, letterSpacing: -0.4, color: Colors.text },
  card: { borderRadius: Radius.card, backgroundColor: Colors.bgCard, paddingHorizontal: 18 },
  row: { paddingVertical: 16, gap: 6 },
  divider: { borderBottomWidth: 1, borderBottomColor: 'rgba(237,241,245,0.07)' },
  name: { fontFamily: Fonts.sans, fontSize: 13, color: Colors.textMuted },
  value: { fontFamily: Fonts.sansBold, fontSize: 16, lineHeight: 24, color: Colors.text },
  note: { fontFamily: Fonts.sans, fontSize: 15, lineHeight: 23, color: Colors.textMuted },
  buttons: { paddingHorizontal: 24, paddingBottom: 12, gap: 10 },
  error: { fontFamily: Fonts.sans, fontSize: 13, color: '#FF8A65', textAlign: 'center' },
});
