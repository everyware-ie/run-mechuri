import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import { CLOSED_TEXT } from '@/lib/drawing';
import { untilText } from '@/lib/runaries';
import { goBackOrHome } from '@/lib/navigation';
import { trackingEnabled } from '../../modules/run-tracking/src/RunTracking';
import { BigButton } from './sheet';

// FRD: docs/specs/frd/group-drawing.md §5 올릴 기록이 없을 때. 고를 것과 올리기는 감춘다.

export function NoRuns({ endDate, today }: { endDate: string; today: string }) {
  const [error, setError] = useState('');
  const over = endDate < today;
  return (
    <>
      <View style={styles.body}>
        <Svg width={220} height={118} viewBox="0 0 200 107" accessible={false}>
          <Path d="M52 84 C36 62 44 34 70 28 C96 22 104 44 124 38 C148 30 164 44 158 62 C152 82 122 72 104 84 C88 96 64 100 52 84"
            fill="none" stroke={Colors.textMuted} strokeWidth={3} strokeLinecap="round" strokeDasharray="0.5 9" />
          <Circle cx={158} cy={62} r={7} fill={Colors.accent} />
        </Svg>
        <Text lineBreakStrategyIOS="hangul-word" style={styles.title}>아직 올릴 러닝이 없어요</Text>
        <Text style={styles.sub}>{over ? CLOSED_TEXT : `${untilText(endDate, today)} 한 번만 뛰면 돼요`}</Text>
        <View style={styles.card}>
          <View style={styles.row}>
            <Text style={styles.ask}>이미 뛰었나요?</Text>
            {/* 건강 앱을 거부했는지 기록이 없는지는 앱이 구분할 수 없다(공통 규칙 §2-1) */}
            <Pressable accessibilityRole="button" hitSlop={10}
              onPress={() => void Linking.openSettings().catch(() => setError('아이폰 설정 → 앱 → Runary에서 건강 데이터 접근을 확인해 주세요'))}>
              <Text style={styles.link}>건강 앱 권한 확인 ›</Text>
            </Pressable>
          </View>
          <Text style={styles.small}>{error || 'Runary와 건강 앱의 야외 러닝을 가져와요'}</Text>
        </View>
      </View>
      <View style={styles.footer}>
        {trackingEnabled && !over && <BigButton title="달리러 갈게요" onPress={() => router.dismissTo('/internal-run')} />}
        <BigButton title={over ? '닫기' : '나중에 달릴게요'} tone="text" onPress={goBackOrHome} />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.md, gap: 12 },
  title: { fontFamily: Fonts.sansBold, fontSize: 24, color: Colors.text, textAlign: 'center', marginTop: 6 },
  sub: { fontFamily: Fonts.sans, fontSize: 15, color: Colors.textMuted, textAlign: 'center' },
  card: { alignSelf: 'stretch', marginTop: 22, padding: 16, gap: 4, borderRadius: Radius.card, backgroundColor: Colors.bgCard },
  row: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, justifyContent: 'space-between', alignItems: 'center', minHeight: 32 },
  ask: { fontFamily: Fonts.sansBold, fontSize: 15, color: Colors.text },
  link: { fontFamily: Fonts.sansBold, fontSize: 14, color: '#FF8A65' },
  small: { fontFamily: Fonts.sans, fontSize: 13, color: Colors.textMuted },
  footer: { paddingHorizontal: Spacing.md, paddingTop: Spacing.sm, gap: 4 },
});
