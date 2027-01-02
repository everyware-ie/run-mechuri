import { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { Colors, Fonts } from '@/constants/theme';
import { PolicyLink } from './policy-links';
import { BigButton, BottomSheet } from './sheet';

// FRD: docs/specs/frd/account-login.md §5-0 저장 동의. 문구는 그 표를 그대로 쓴다.
const DETAIL = [
  ['기록', '측정한 러닝, 리캡에 쓴 건강 앱 달리기'],
  ['항목', '시각, 거리, 시간, 페이스, 경로, 심박, 걸음 수, 케이던스, 실내 여부'],
  ['용도', '백업, 나중에 리캡 다시 보기. 백업을 앱으로 불러오는 기능은 아직 없어요'],
  ['보관', '탈퇴할 때까지'],
];

type Props = {
  /** 답을 저장한다. 실패하면 창에 남아 다시 누르게 한다 */
  onAnswer: (yes: boolean) => Promise<void>;
  /** 답하지 않고 창 바깥을 눌렀다. 동의로도 거절로도 치지 않는다 */
  onClose: () => void;
};

export function HealthConsentSheet({ visible, onDismissed, ...props }: Props & { visible: boolean; onDismissed?: () => void }) {
  return (
    <BottomSheet visible={visible} onClose={props.onClose} onDismissed={onDismissed}>
      <Body onAnswer={props.onAnswer} />
    </BottomSheet>
  );
}

// 창이 닫히면 사라져서, 다시 열면 처음 모습에서 시작한다
function Body({ onAnswer }: Pick<Props, 'onAnswer'>) {
  const { height } = useWindowDimensions();
  const answered = useRef(false);
  const [detail, setDetail] = useState(false);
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
    <>
      {/* 글씨를 크게 쓰는 아이폰에서도 버튼은 늘 보인다 */}
      <ScrollView style={{ flexGrow: 0, maxHeight: height * 0.6 }} bounces={false}>
        <Text accessibilityRole="header" lineBreakStrategyIOS="hangul-word" style={styles.title}>러닝 기록을 계정에 저장할까요?</Text>
        {!detail && <Text lineBreakStrategyIOS="hangul-word" style={styles.sub}>측정한 러닝과 리캡에 쓴 건강 앱 달리기를 경로, 심박까지 백업하고 탈퇴하면 지워요.</Text>}
        <Text lineBreakStrategyIOS="hangul-word" style={[styles.sub, !detail && { marginTop: 0 }]}>동의하지 않아도 그대로 쓸 수 있어요.</Text>
        {detail ? (
          <>
            <View style={styles.table}>
              {DETAIL.map(([name, value]) => (
                <View key={name} accessible style={styles.row}>
                  <Text style={styles.name}>{name}</Text>
                  <Text lineBreakStrategyIOS="hangul-word" style={styles.value}>{value}</Text>
                </View>
              ))}
            </View>
            <PolicyLink policy="privacy" />
          </>
        ) : (
          <Pressable onPress={() => setDetail(true)} accessibilityRole="button" style={({ pressed }) => [styles.more, pressed && { opacity: 0.6 }]}>
            <Text style={styles.moreText}>저장하는 항목 보기</Text>
          </Pressable>
        )}
      </ScrollView>
      {failed && <Text style={styles.error} accessibilityLiveRegion="polite">저장하지 못했어요. 다시 눌러 주세요.</Text>}
      <View>
        <BigButton title="동의할게요" onPress={() => { void answer(true); }} />
        <View style={{ height: 8 }} />
        <BigButton title="괜찮아요" tone="soft" onPress={() => { void answer(false); }} />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  title: { marginTop: 6, paddingHorizontal: 4, fontFamily: Fonts.sansBold, fontSize: 24, lineHeight: 32, letterSpacing: -0.3, color: Colors.text },
  sub: { marginTop: 10, paddingHorizontal: 4, fontFamily: Fonts.sans, fontSize: 16, lineHeight: 25, color: Colors.textMuted },
  more: { minHeight: 44, paddingHorizontal: 4, alignSelf: 'flex-start', justifyContent: 'center' },
  moreText: { fontFamily: Fonts.sans, fontSize: 15, color: Colors.textMuted, textDecorationLine: 'underline' },
  table: { marginTop: 16, marginHorizontal: 4, borderTopWidth: 1, borderTopColor: Colors.border },
  row: { flexDirection: 'row', paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: Colors.border },
  name: { width: 58, fontFamily: Fonts.sans, fontSize: 16, lineHeight: 23, color: Colors.textMuted },
  value: { flex: 1, fontFamily: Fonts.sans, fontSize: 16, lineHeight: 23, color: Colors.text },
  error: { fontFamily: Fonts.sans, fontSize: 14, color: '#FF8A65', textAlign: 'center' },
});
