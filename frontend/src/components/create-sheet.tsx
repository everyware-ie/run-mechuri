import * as Clipboard from 'expo-clipboard';
import { useEffect, useRef, useState } from 'react';
import { Keyboard, Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';

import { Colors, Fonts } from '@/constants/theme';
import { createBoard, errorText, type BoardView } from '@/lib/drawing';
import {
  MAX_BOARD_NAME, dayText, defaultName, earliestEnd, inviteMessage, koreaToday, quickOf, thisMonth, thisWeek, withStart, type Period,
} from '@/lib/runaries';
import { CALENDAR_WIDTH, PeriodCalendar, type PeriodSide } from './period-calendar';
import { BigButton, BottomSheet } from './sheet';

// FRD: docs/specs/frd/group-drawing.md §2 만들기
// 아래 셋 중 하나를 누를 때 만들어진다. 열어만 보고 닫으면 아무것도 만들어지지 않는다.
// 창의 높이는 이름을 고치거나 달력을 열어도 바뀌지 않는다.

/** 만든 뒤에 할 일. copied면 다음 화면에서 복사했다고 알리고, pick이면 바로 올리기로 간다. */
export type CreatedNext = 'open' | 'copied' | 'pick';

export function CreateSheet({ visible, onClose, onCreated }: {
  visible: boolean; onClose: () => void; onCreated: (board: BoardView, next: CreatedNext) => void;
}) {
  // 닫았다 다시 열면 처음 값에서 시작한다
  return visible ? <Sheet onClose={onClose} onCreated={onCreated} /> : null;
}

const SIDES: PeriodSide[] = ['startDate', 'endDate'];

function Sheet({ onClose, onCreated }: { onClose: () => void; onCreated: (board: BoardView, next: CreatedNext) => void }) {
  const [today] = useState(() => koreaToday());
  const [period, setPeriod] = useState<Period>(() => thisWeek(today));
  const [name, setName] = useState('');
  const [naming, setNaming] = useState(false);
  const [side, setSide] = useState<PeriodSide | null>(null);
  const [sheetHeight, setSheetHeight] = useState(0);
  const [periodTop, setPeriodTop] = useState(0);
  const [busy, setBusy] = useState<CreatedNext | null>(null);
  const [error, setError] = useState('');
  const working = useRef(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const quick = quickOf(period, today);
  const future = period.startDate > today;
  const openSide = (next: PeriodSide) => { Keyboard.dismiss(); setNaming(false); setSide((now) => (now === next ? null : next)); };
  const pick = (day: string) => {
    if (side === 'startDate') {
      // 시작하는 날을 고르면 달력이 닫히지 않고 끝나는 날로 이어진다
      setPeriod((p) => withStart(p, day));
      setSide('endDate');
    } else {
      setPeriod((p) => ({ ...p, endDate: day }));
      setSide(null);
    }
  };
  const setQuick = (next: Period) => { setSide(null); setPeriod(next); };

  const create = async (next: CreatedNext) => {
    if (working.current) return;
    working.current = true; setBusy(next); setError(''); setSide(null);
    try {
      const board = await createBoard({ name: name.trim(), ...period });
      // 이미 만들어졌으므로 보내기나 복사에 실패해도 만든 것을 연다
      const message = inviteMessage(board, today);
      if (next === 'open') await Share.share({ message }).catch(() => {});
      const copied = next === 'copied' && await Clipboard.setStringAsync(message).catch(() => false);
      if (alive.current) onCreated(board, next === 'copied' && !copied ? 'open' : next);
    } catch (e) {
      if (alive.current) { setError(errorText(e)); setBusy(null); }
    } finally {
      working.current = false;
    }
  };

  return (
    <BottomSheet visible onClose={onClose} onSheetLayout={(e) => setSheetHeight(e.nativeEvent.layout.height)}
      overlay={side && (
        <View style={StyleSheet.absoluteFill} accessibilityViewIsModal onAccessibilityEscape={() => setSide(null)}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setSide(null)} accessibilityRole="button" accessibilityLabel="달력 닫기" />
          {/* 달력이 떠 있어도 날짜 두 개는 바로 누를 수 있게 줄을 비워 둔다 */}
          <View style={[styles.dates, styles.datesOver, { bottom: sheetHeight - periodTop - ROW }]}>
            <DateCells period={period} side={side} onPress={openSide} />
          </View>
          <View style={[styles.popover, { bottom: sheetHeight - periodTop + 10 }]}>
            <PeriodCalendar key={side} side={side} period={period} today={today}
              earliest={side === 'endDate' ? earliestEnd(period, today) : null} onPick={pick} />
          </View>
        </View>
      )}>
      <Text style={styles.title}>누구와 함께할까요?</Text>
      <View style={styles.row}>
        <Text style={styles.label}>이름</Text>
        {naming ? (
          <TextInput value={name} onChangeText={setName} maxLength={MAX_BOARD_NAME} autoFocus returnKeyType="done"
            onBlur={() => setNaming(false)} onSubmitEditing={() => setNaming(false)} maxFontSizeMultiplier={1.2}
            placeholder={defaultName(period, today)} placeholderTextColor={Colors.textMuted} accessibilityLabel="이름" style={styles.input} />
        ) : (
          <Pressable onPress={() => { setSide(null); setNaming(true); }} accessibilityRole="button" accessibilityHint="이름을 고칩니다" hitSlop={8} style={styles.nameChip}>
            <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={styles.chipText}>{name.trim() || defaultName(period, today)} ›</Text>
          </Pressable>
        )}
      </View>
      <View style={styles.row} onLayout={(e) => setPeriodTop(e.nativeEvent.layout.y)}>
        <Text style={styles.label}>기간</Text>
        <View style={styles.periodRight}>
          <Chip title="이번 주" on={quick === 'week'} onPress={() => setQuick(thisWeek(today))} />
          <Chip title="이번 달" on={quick === 'month'} onPress={() => setQuick(thisMonth(today))} />
          <View style={styles.dates}><DateCells period={period} side={side} onPress={openSide} /></View>
        </View>
      </View>
      {/* 오류가 나와도 창의 높이가 바뀌지 않게 자리를 비워 둔다 */}
      <Text accessibilityRole={error ? 'alert' : undefined} numberOfLines={1} adjustsFontSizeToFit style={styles.error}>{error}</Text>
      <BigButton title="초대 보내기" busy={busy === 'open'} disabled={!!busy && busy !== 'open'} onPress={() => { void create('open'); }} />
      <BigButton title="링크 복사" tone="gray" busy={busy === 'copied'} disabled={!!busy && busy !== 'copied'} onPress={() => { void create('copied'); }} />
      <BigButton title="내 러닝부터 올릴게요" tone="text" busy={busy === 'pick'} disabled={future || (!!busy && busy !== 'pick')} onPress={() => { void create('pick'); }} />
    </BottomSheet>
  );
}

function Chip({ title, on, onPress }: { title: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }} hitSlop={{ top: 8, bottom: 8 }}
      style={[styles.chip, on && styles.chipOn]}>
      <Text maxFontSizeMultiplier={1.2} style={[styles.chipText, on && styles.chipTextOn]}>{title}</Text>
    </Pressable>
  );
}

function DateCells({ period, side, onPress }: { period: Period; side: PeriodSide | null; onPress: (side: PeriodSide) => void }) {
  return SIDES.map((s, i) => (
    <View key={s} style={styles.dateItem}>
      {i === 1 && <Text style={styles.tilde}>~</Text>}
      <Pressable onPress={() => onPress(s)} accessibilityRole="button" accessibilityState={{ expanded: side === s }} hitSlop={{ top: 9, bottom: 9 }}
        accessibilityLabel={`${s === 'startDate' ? '시작하는' : '끝나는'} 날 ${dayText(period[s])}`}
        style={[styles.date, side === s && styles.dateOn]}>
        <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={[styles.dateText, side === s && { color: '#FF8A65' }]}>{dayText(period[s])}</Text>
      </Pressable>
    </View>
  ));
}

const ROW = 34;
const styles = StyleSheet.create({
  title: { fontFamily: Fonts.sansBold, fontSize: 22, color: Colors.text, marginBottom: 2 },
  row: { height: ROW, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: { fontFamily: Fonts.sansBold, fontSize: 15, color: Colors.text },
  nameChip: { maxWidth: 260, height: 32, borderRadius: 16, paddingHorizontal: 13, justifyContent: 'center', backgroundColor: 'rgba(237,241,245,0.08)' },
  input: {
    width: 230, height: 32, borderRadius: 16, borderWidth: 1.5, borderColor: Colors.accent, paddingHorizontal: 13, paddingVertical: 0,
    backgroundColor: Colors.bgCard, fontFamily: Fonts.sans, fontSize: 14, color: Colors.text,
  },
  periodRight: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  chip: { height: 32, borderRadius: 16, paddingHorizontal: 11, justifyContent: 'center', backgroundColor: 'rgba(237,241,245,0.08)' },
  chipOn: { backgroundColor: Colors.text },
  chipText: { fontFamily: Fonts.sansBold, fontSize: 13, color: Colors.text },
  chipTextOn: { color: Colors.accentText },
  dates: { flexDirection: 'row', alignItems: 'center', height: 32, borderRadius: 16, paddingHorizontal: 3, backgroundColor: '#2C3138' },
  datesOver: { position: 'absolute', right: 18, marginBottom: 1 },
  dateItem: { flexDirection: 'row', alignItems: 'center' },
  date: { width: 66, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  dateOn: { backgroundColor: 'rgba(237,241,245,0.1)' },
  dateText: { fontFamily: Fonts.sansBold, fontSize: 13, color: Colors.text, fontVariant: ['tabular-nums'] },
  tilde: { fontFamily: Fonts.sans, fontSize: 13, color: Colors.textMuted },
  popover: { position: 'absolute', right: 15, width: CALENDAR_WIDTH },
  error: { height: 18, fontFamily: Fonts.sans, fontSize: 13, color: Colors.danger, textAlign: 'center' },
});
