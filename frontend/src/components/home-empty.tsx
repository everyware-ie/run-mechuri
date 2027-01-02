import { Image } from 'expo-image';
import { useIsFocused } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { IDENTITY_SMOOTH, IDENTITY_STAMP, IDENTITY_TRANSFORM, RoutePreview } from '@/components/route-preview';
import { BigButton } from '@/components/sheet';
import { DEFAULT_BACKGROUNDS } from '@/constants/default-backgrounds';
import { Colors, FontSize, Fonts } from '@/constants/theme';
import { createSampleRun } from '@/lib/sample-run';

// FRD: home-and-library §4 첫 실행. 만든 영상이 없을 때 무엇을 만드는지 견본 영상으로 보인다.

const { run: RUN, track: TRACK } = createSampleRun();
const STAMP = { ...IDENTITY_STAMP, enabled: { distance: true, time: true, pace: true, heartRate: false, date: false, place: false } };
const WIDTH = 180;
const HEIGHT = 320;

export function HomeEmpty({ onPress, minHeight }: { onPress: () => void; minHeight: number }) {
  const focused = useIsFocused();
  return (
    <View style={[styles.wrap, { minHeight }]}>
      <View style={styles.video} accessible accessibilityRole="image" accessibilityLabel="하트 모양으로 달린 경로로 만든 영상">
        <Image source={DEFAULT_BACKGROUNDS[0].source} style={StyleSheet.absoluteFill} contentFit="cover" />
        <RoutePreview points={TRACK.coordinates} preset="light-runner" transform={IDENTITY_TRANSFORM} smoothOptions={IDENTITY_SMOOTH}
          run={RUN} stampConfig={STAMP} isInteracting={false} playing={focused} viewWidth={WIDTH} viewHeight={HEIGHT} />
      </View>
      <View style={styles.texts}>
        <Text style={styles.title}>달린 경로가 영상이 돼요</Text>
        <Text lineBreakStrategyIOS="hangul-word" style={styles.sub}>기록이 없으면 샘플로 만들어 볼 수 있어요</Text>
      </View>
      <View style={styles.button}><BigButton title="첫 영상 만들기" onPress={onPress} /></View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center', gap: 22, paddingVertical: 12 },
  video: { width: WIDTH, height: HEIGHT, borderRadius: 20, overflow: 'hidden', backgroundColor: Colors.bgCard },
  texts: { alignItems: 'center', gap: 4 },
  title: { fontFamily: Fonts.sansBold, fontSize: FontSize.group, color: Colors.text },
  sub: { fontFamily: Fonts.sans, fontSize: FontSize.body, lineHeight: 24, color: Colors.textMuted, textAlign: 'center' },
  button: { alignSelf: 'stretch' },
});
