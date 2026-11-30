import { StyleSheet, Text, View } from 'react-native';

import { Colors, Fonts } from '@/constants/theme';
import { sizeScale, statTexts, type CellRecord, type StatOptions } from '@/lib/drawing';

// FRD: docs/specs/frd/group-drawing.md §5 칸 러닝 데이터
// 모양 4가지(쌓기, 한 줄, 띠, 거리 강조)와 크기 3단계. 글자가 칸 밖으로 나가지 않게 한 줄은 칸 폭에 맞춰 줄인다.

type Props = StatOptions & {
  name: string;
  record: CellRecord;
  /** 칸의 폭(dp). 글자 크기의 기준이다. */
  width: number;
  /** 칸의 높이(dp). 띠 모양의 위치 기준이다. */
  height?: number;
};

/** 칸 안에서 글자만 그린다. 놓을 자리는 부르는 쪽이 정한다(띠는 `StatBar`를 쓴다). */
export function StatBlock({ statStyle, statSize, showTime, showPace, name, record, width }: Props) {
  const t = statTexts(record, name, { showTime, showPace });
  const base = Math.max(10, Math.min(16, width / 12)) * sizeScale(statSize);
  const rest = [t.time, t.pace].filter(Boolean) as string[];

  if (statStyle === 'ROW' || statStyle === 'BAR') {
    return (
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5}
        style={[styles.name, { fontSize: base, maxWidth: width - 8 }]}>
        {[t.name, t.distance, ...rest].join(' · ')}
      </Text>
    );
  }
  if (statStyle === 'FOCUS') {
    return (
      <View style={styles.center}>
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5}
          style={[styles.big, { fontSize: base * 2.1, maxWidth: width - 8 }]}>{t.distance}</Text>
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5}
          style={[styles.small, { fontSize: base * 0.9, maxWidth: width - 8 }]}>{[t.name, ...rest].join(' · ')}</Text>
      </View>
    );
  }
  return (
    <View style={styles.center}>
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5}
        style={[styles.name, { fontSize: base, maxWidth: width - 8 }]}>{t.name}</Text>
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5}
        style={[styles.stat, { fontSize: base - 1, maxWidth: width - 8 }]}>{t.distance}</Text>
      {rest.map((line) => (
        <Text key={line} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5}
          style={[styles.stat, { fontSize: base - 1, maxWidth: width - 8 }]}>{line}</Text>
      ))}
    </View>
  );
}

/** 띠 모양일 때 칸 아래에 까는 반투명 띠. 글자는 그 안에 한 줄로 들어간다. */
export function StatBar(props: Props) {
  return (
    <View style={styles.bar}>
      <StatBlock {...props} />
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', gap: 1 },
  name: { color: Colors.text, fontFamily: Fonts.sansBold },
  stat: { color: Colors.text, fontFamily: Fonts.mono },
  big: { color: Colors.text, fontFamily: Fonts.mono, fontWeight: '700' },
  small: { color: Colors.text, fontFamily: Fonts.sansBold, opacity: 0.9 },
  bar: {
    position: 'absolute', left: 0, right: 0, bottom: 0, paddingVertical: 8, alignItems: 'center',
    backgroundColor: 'rgba(11,13,16,0.62)',
  },
});
