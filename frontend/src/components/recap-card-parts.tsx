import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Circle, G, Path, Rect, Svg, Text as SvgText } from 'react-native-svg';

import { Colors, Fonts } from '@/constants/theme';
import { RECAP_YEAR, type Period } from '@/lib/recap';

// 리캡 카드의 조각들. 시안 recap-prototype의 .tl, .big, .stat, .chip과 막대·달력·동그라미 그림 값을 옮겼다.

// 리캡의 숫자·라벨도 Pretendard로 쓴다(2026-12-28 지민). 'Runary' 글자 로고만 Space Grotesk다
export const DISPLAY = Fonts.sansBold;
export const LABEL = Fonts.sans;
export const BRAND = 'SpaceGrotesk_700Bold';
const MUTED_BAR = 'rgba(237,241,245,0.2)';

/** 막대 그래프. 가장 큰 값이 꽉 찬 높이이고, 0인 칸도 2px 바닥을 남긴다(시안 시간대 막대) */
export function Bars({ values, labels, width, height, highlight, barWidth, labelSize = 10, onPressBar }: {
  values: number[]; labels: (string | null)[]; width: number; height: number; highlight: number | null;
  barWidth: number; labelSize?: number; onPressBar?: (index: number) => void;
}) {
  const max = Math.max(1, ...values);
  const plot = height - 20;
  const step = values.length > 1 ? (width - barWidth) / (values.length - 1) : 0;
  return (
    <Svg width={width} height={height}>
      {values.map((v, i) => {
        const h = Math.max(2, (v / max) * plot);
        const x = i * step;
        const on = i === highlight;
        return (
          <Rect key={`b${i}`} x={x} y={plot - h} width={barWidth} height={h} rx={Math.min(4, barWidth / 3)}
            fill={on ? Colors.accent : MUTED_BAR} />
        );
      })}
      {/* 막대 사이를 눌러도 가까운 막대가 골라지게, 막대마다 칸 전체 폭의 투명한 터치 영역을 위에 덮는다.
          카드 넘김으로 새어 나가지 않는다(2026-12-29 피드백) */}
      {onPressBar && values.map((_, i) => {
        const center = i * step + barWidth / 2;
        const half = values.length > 1 ? step / 2 : width / 2;
        const left = Math.max(0, center - half);
        const right = Math.min(width, center + half);
        return <Rect key={`t${i}`} x={left} y={0} width={right - left} height={height} fill="transparent" onPress={() => onPressBar(i)} />;
      })}
      {labels.map((label, i) => label && (
        <SvgText key={`l${i}`} x={i * step + barWidth / 2} y={height - 5} textAnchor="middle" fontSize={labelSize}
          fontFamily={LABEL} fill={i === highlight ? Colors.text : Colors.textMuted}>{label}</SvgText>
      ))}
    </Svg>
  );
}

/** 카드 4: 동그라미 하나가 비유 단위 한 번. 마지막은 남은 만큼만 채운다 */
export function Circles({ ratio, max = 30, size = 40 }: { ratio: number; max?: number; size?: number }) {
  // ponytail: 너무 많이 뛴 사람은 max개에서 자른다. 줄 수가 넘치면 크기를 줄이는 방식으로 바꾼다
  const count = Math.min(max, Math.ceil(ratio));
  const r = size / 2 - 3, len = 2 * Math.PI * r, c = size / 2;
  return (
    <View style={styles.circles}>
      {Array.from({ length: count }, (_, i) => {
        const fill = Math.max(0, Math.min(1, ratio - i));
        return (
          <Svg key={i} width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
            <Circle cx={c} cy={c} r={r} fill="none" stroke="rgba(237,241,245,0.12)" strokeWidth={2} />
            <Circle cx={c} cy={c} r={r} fill="none" stroke={Colors.accent} strokeWidth={2}
              strokeDasharray={`${len * fill} ${len}`} rotation={-90} origin={`${c}, ${c}`} />
          </Svg>
        );
      })}
    </View>
  );
}

/** 경로가 없을 때(E3) 경로 자리에 놓는 한 해 달력. 한 줄이 한 달이다 */
export function YearCalendar({ runDays, cell = 7, gap = 3 }: { runDays: string[]; cell?: number; gap?: number }) {
  const ran = new Set(runDays);
  return (
    <View style={{ gap: gap + 2 }} accessibilityRole="image" accessibilityLabel={`뛴 날 ${runDays.length}일을 표시한 ${RECAP_YEAR}년 달력`}>
      {Array.from({ length: 12 }, (_, m) => {
        const days = new Date(RECAP_YEAR, m + 1, 0).getDate();
        return (
          <View key={m} style={[styles.calendarRow, { gap }]}>
            <Text style={[styles.mono, { width: cell * 3.2, fontSize: Math.max(6, cell * 1.4) }]}>{m + 1}</Text>
            {Array.from({ length: days }, (_, d) => {
              const on = ran.has(`${RECAP_YEAR}-${String(m + 1).padStart(2, '0')}-${String(d + 1).padStart(2, '0')}`);
              return <View key={d} style={[{ width: cell, height: cell, borderRadius: 2 }, on ? styles.dayOn : styles.dayOff]} />;
            })}
          </View>
        );
      })}
    </View>
  );
}

export function Stat({ label, value, size = 20 }: { label: string; value: string; size?: number }) {
  return (
    <View style={{ gap: 6, flex: 1 }}>
      <Text style={styles.statKey}>{label}</Text>
      <Text style={[styles.statValue, { fontSize: size }]}>{value}</Text>
    </View>
  );
}

/** 아래쪽에 선을 두고 두 칸으로 나눈 숫자 줄(카드 5·7) */
export function StatRow({ children }: { children: ReactNode }) {
  return <View style={styles.statRow}>{children}</View>;
}

export function Chip({ children }: { children: ReactNode }) {
  return <View style={styles.chip}><Text style={styles.chipText}>{children}</Text></View>;
}

/** 큰 숫자 + 단위(시안 .big .unit) */
export function BigNumber({ value, unit, size = 64 }: { value: string; unit?: string; size?: number }) {
  return (
    <Text style={[styles.big, { fontSize: size, lineHeight: size, letterSpacing: -size * 0.04 }]}>
      {value}{unit && <Text style={styles.unit}> {unit}</Text>}
    </Text>
  );
}

export const cardText = StyleSheet.create({
  title: { fontFamily: Fonts.sansBold, fontSize: 26, lineHeight: 36, letterSpacing: -0.4, color: Colors.text },
  sub: { fontFamily: Fonts.sans, fontSize: 15, lineHeight: 24, color: Colors.textMuted },
  glow: { textShadowColor: 'rgba(255,90,43,0.55)', textShadowRadius: 18, textShadowOffset: { width: 0, height: 0 } },
  box: { borderRadius: 16, backgroundColor: Colors.bgCard, paddingVertical: 14, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 10 },
  boxText: { fontFamily: Fonts.sansBold, fontSize: 15, lineHeight: 22, color: Colors.text, flexShrink: 1 },
});

/** FRD §6: 러너 유형 동그라미 안 그림. 시안 C6+의 시간대별 그림 5종, 시간대가 없으면 경로 고리. 180 기준 좌표 */
export function RunnerArt({ period, size }: { period: Period | null; size: number }) {
  const line = '#FFB49A';
  const hill = <Path d="M24 122c22 8 40-22 66-22s36 22 66 14" fill="none" stroke={line} strokeWidth={2.4} strokeLinecap="round" />;
  const ink = { stroke: Colors.text, strokeWidth: 2.2, strokeLinecap: 'round' as const };
  const art = {
    새벽: <>{hill}<Path d="M66 100a24 24 0 0 1 48 0" fill="none" {...ink} /><Path d="M90 66v-10M62 78l-7-7M118 78l7-7" {...ink} /></>,
    아침: <>{hill}<Circle cx={112} cy={66} r={15} fill="none" {...ink} /><Path d="M112 40v-8M112 92v8M86 66h-8M138 66h8M94 48l-6-6M130 48l6-6" {...ink} /></>,
    낮: <>{hill}<Circle cx={90} cy={58} r={20} fill={Colors.text} opacity={0.92} /><Circle cx={90} cy={58} r={30} fill="none" stroke={Colors.text} strokeWidth={1.6} strokeDasharray="3 6" /></>,
    저녁: <><Path d="M48 104a42 42 0 0 1 84 0" fill={Colors.accent} opacity={0.85} /><Path d="M30 104h120M44 116h92M58 128h64" stroke={line} strokeWidth={2.2} strokeLinecap="round" /></>,
    밤: <>{hill}<Path d="M108 44a24 24 0 1 0 18 38a20 20 0 1 1-18-38z" fill="none" {...ink} /><G fill={Colors.text}><Circle cx={58} cy={52} r={2} /><Circle cx={72} cy={80} r={1.5} /><Circle cx={134} cy={100} r={1.5} /><Circle cx={50} cy={90} r={1.2} /></G></>,
  };
  return (
    <Svg width={size} height={size} viewBox="0 0 180 180">
      {period ? art[period] : <Path d="M60 120c-10-24 4-52 30-58s46 14 42 38-34 34-52 30-16-4-20-10z" fill="none" stroke={line} strokeWidth={2.4} strokeLinecap="round" />}
    </Svg>
  );
}

const styles = StyleSheet.create({
  mono: { fontFamily: LABEL, fontSize: 11, letterSpacing: 1.3, color: Colors.textMuted },
  circles: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  calendarRow: { flexDirection: 'row', alignItems: 'center' },
  dayOff: { backgroundColor: 'rgba(237,241,245,0.1)' },
  dayOn: { backgroundColor: Colors.accent, shadowColor: Colors.accent, shadowOpacity: 0.7, shadowRadius: 3, shadowOffset: { width: 0, height: 0 } },
  statKey: { fontFamily: LABEL, fontSize: 11, letterSpacing: 1.1, color: Colors.textMuted },
  statValue: { fontFamily: Fonts.sansBold, letterSpacing: -0.4, color: Colors.text },
  statRow: { flexDirection: 'row', gap: 10, borderTopWidth: 1, borderTopColor: 'rgba(237,241,245,0.1)', paddingTop: 14 },
  chip: { height: 36, paddingHorizontal: 14, borderRadius: 18, backgroundColor: 'rgba(237,241,245,0.08)', justifyContent: 'center' },
  chipText: { fontFamily: Fonts.sansBold, fontSize: 14, color: Colors.text },
  big: { fontFamily: DISPLAY, color: Colors.text },
  unit: { fontFamily: DISPLAY, fontSize: 22, letterSpacing: 0, color: Colors.textMuted },
});
