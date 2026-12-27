import { SymbolView } from 'expo-symbols';
import { useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';

import { Colors, Fonts } from '@/constants/theme';
import { addMonths, calendarDays, dayText, monthText, weekdayOf, type Period } from '@/lib/runaries';

// FRD: docs/specs/frd/group-drawing.md §2 기간 (달력)
// 달은 손가락으로 옆으로 밀거나 화살표로 넘긴다. 달마다 여섯 줄이라 높이가 바뀌지 않는다.

export type PeriodSide = 'startDate' | 'endDate';
export const CALENDAR_WIDTH = 326;
const PAGE = CALENDAR_WIDTH - 24;
const CELL = PAGE / 7;
/** 앞뒤로 10년. 시작하는 날에는 제한이 없지만 목록에는 끝이 있어야 한다. */
const RANGE = 120;
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];

export function PeriodCalendar({ side, period, today, earliest, onPick }: {
  side: PeriodSide; period: Period; today: string;
  /** 고를 수 있는 가장 이른 날. 없으면 제한이 없다 */
  earliest: string | null;
  onPick: (day: string) => void;
}) {
  const [months] = useState(() => {
    const from = earliest ? earliest.slice(0, 7) : addMonths(today.slice(0, 7), -RANGE);
    const until = addMonths(today.slice(0, 7), RANGE);
    const list: string[] = [];
    for (let m = from; m <= until; m = addMonths(m, 1)) list.push(m);
    return list;
  });
  const [index, setIndex] = useState(() => Math.max(0, months.indexOf(period[side].slice(0, 7))));
  const list = useRef<FlatList<string>>(null);
  const go = (to: number) => {
    if (to < 0 || to >= months.length) return;
    setIndex(to);
    list.current?.scrollToIndex({ index: to, animated: true });
  };
  const settled = (e: NativeSyntheticEvent<NativeScrollEvent>) => setIndex(Math.round(e.nativeEvent.contentOffset.x / PAGE));
  const title = side === 'startDate' ? '시작하는 날' : '끝나는 날';

  return (
    <View style={styles.box} accessibilityLabel={`${title} 고르기`}>
      <View style={styles.head}>
        <Text maxFontSizeMultiplier={1.2} style={styles.title}>{title}</Text>
        <View style={styles.nav}>
          <Arrow name="chevron.left" label="이전 달" disabled={index === 0} onPress={() => go(index - 1)} />
          <Text maxFontSizeMultiplier={1.2} style={styles.month} accessibilityLiveRegion="polite">{monthText(months[index])}</Text>
          <Arrow name="chevron.right" label="다음 달" disabled={index === months.length - 1} onPress={() => go(index + 1)} />
        </View>
      </View>
      <View style={styles.week}>{WEEK.map((w) => <Text maxFontSizeMultiplier={1.2} key={w} style={styles.weekText}>{w}</Text>)}</View>
      <FlatList
        ref={list} data={months} keyExtractor={(m) => m} horizontal pagingEnabled showsHorizontalScrollIndicator={false}
        initialScrollIndex={index} getItemLayout={(_, i) => ({ length: PAGE, offset: PAGE * i, index: i })}
        initialNumToRender={1} maxToRenderPerBatch={2} windowSize={3} onMomentumScrollEnd={settled}
        style={styles.pages}
        renderItem={({ item }) => <Month month={item} side={side} period={period} today={today} earliest={earliest} onPick={onPick} />}
      />
    </View>
  );
}

function Arrow({ name, label, disabled, onPress }: { name: 'chevron.left' | 'chevron.right'; label: string; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} hitSlop={4}
      style={[styles.arrow, disabled && { opacity: 0.22 }]}>
      <SymbolView name={name} size={15} weight="bold" tintColor={Colors.text} />
    </Pressable>
  );
}

function Month({ month, side, period, today, earliest, onPick }: {
  month: string; side: PeriodSide; period: Period; today: string; earliest: string | null; onPick: (day: string) => void;
}) {
  const { startDate, endDate } = period;
  return (
    <View style={styles.grid}>
      {calendarDays(month).map((day) => {
        const weekday = weekdayOf(day);
        const edge = day === startDate || day === endDate;
        const inside = startDate !== endDate && day >= startDate && day <= endDate;
        const current = day === period[side];
        const disabled = !!earliest && day < earliest;
        return (
          <Pressable key={day} onPress={() => onPick(day)} disabled={disabled} style={styles.cell}
            accessibilityRole="button" accessibilityLabel={dayText(day)} accessibilityState={{ selected: edge, disabled }}>
            {inside && (
              <View style={[styles.band,
                day === startDate ? { left: CELL / 2 - 18, ...styles.bandLeft } : weekday === 0 && styles.bandLeft,
                day === endDate ? { right: CELL / 2 - 18, ...styles.bandRight } : weekday === 6 && styles.bandRight]} />
            )}
            <View style={[styles.day, edge && styles.dayOther, current && styles.dayCurrent]}>
              <Text maxFontSizeMultiplier={1.2} style={[styles.dayText, day.slice(0, 7) !== month && { color: '#A4AEB9' },
                day === today && !edge && styles.todayText, edge && { fontFamily: Fonts.sansBold, color: Colors.text },
                current && { color: Colors.accentText }, disabled && !inside && { opacity: 0.3 }]}>
                {Number(day.slice(8))}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    width: CALENDAR_WIDTH, paddingTop: 10, paddingHorizontal: 12, paddingBottom: 12, borderRadius: 22, backgroundColor: '#2B323B',
    shadowColor: '#000', shadowOpacity: 0.6, shadowRadius: 24, shadowOffset: { width: 0, height: 14 },
  },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 8, paddingBottom: 2 },
  title: { fontFamily: Fonts.sansBold, fontSize: 16, color: Colors.text },
  nav: { flexDirection: 'row', alignItems: 'center' },
  arrow: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  month: { minWidth: 96, textAlign: 'center', fontFamily: Fonts.sansBold, fontSize: 14.5, color: Colors.text, fontVariant: ['tabular-nums'] },
  week: { flexDirection: 'row', width: PAGE },
  weekText: { width: CELL, textAlign: 'center', fontFamily: Fonts.sans, fontSize: 11.5, lineHeight: 20, color: '#8B96A2', paddingBottom: 2 },
  pages: { width: PAGE, height: 240, flexGrow: 0 },
  grid: { width: PAGE, height: 240, flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: CELL, height: 40, alignItems: 'center', justifyContent: 'center' },
  band: { position: 'absolute', top: 2, bottom: 2, left: 0, right: -1, backgroundColor: '#50373A' },
  bandLeft: { borderTopLeftRadius: 18, borderBottomLeftRadius: 18 },
  bandRight: { borderTopRightRadius: 18, borderBottomRightRadius: 18 },
  day: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  dayOther: { backgroundColor: '#8A4A3A' },
  dayCurrent: { backgroundColor: Colors.accent },
  dayText: { fontFamily: Fonts.sans, fontSize: 15.5, color: Colors.text, fontVariant: ['tabular-nums'] },
  todayText: { fontFamily: Fonts.sansBold, color: '#FF8A65' },
});
