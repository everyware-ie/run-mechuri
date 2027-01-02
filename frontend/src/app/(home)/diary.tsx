import { router, useFocusEffect, useIsFocused } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AppState, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { cancelAnimation, Easing, ReduceMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TabTitle } from '@/components/tab-title';
import { BottomToast } from '@/components/toast';
import { useQuailToast } from '@/hooks/use-quail-toast';
import { DiaryMarkerIcon } from '@/components/diary-marker';
import { DiaryStrideMarker, DIARY_STRIDE_DURATION_MS } from '@/components/diary-stride-marker';
import { Colors, FontSize, Fonts, Radius, Spacing } from '@/constants/theme';
import { achievedRunWeeks, dayKey, formatClock, formatDuration, formatKm, groupRunsByDay, monthCells, monthStats, recentWeeks, sundayOf, type DayRun, type RunsByDay } from '@/lib/diary';
import { DEFAULT_DIARY_MARKER, loadCelebratedDiaryWeek, loadDiaryMarker, saveCelebratedDiaryWeek, saveDiaryMarker, type DiaryMarker } from '@/lib/diary-marker-store';
import { Tracking, trackingEnabled } from '../../../modules/run-tracking/src/RunTracking';

// FRD: docs/specs/frd/diary.md. 일요일에 한 주가 시작한다.
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
// 0번 칸이 일요일, 6번 칸이 토요일이다.
const weekendColor = (column: number) => column === 0 || column === 6 ? Colors.weekend : undefined;
const DONE_HEIGHT = 52;
const MARKER_NAMES: Record<DiaryMarker, string> = { quail: '메추리', person: '사람' };

export default function DiaryScreen() {
  const quail = useQuailToast();
  const isFocused = useIsFocused();
  const [runs, setRuns] = useState<RunsByDay>(new Map());
  const [marker, setMarker] = useState<DiaryMarker>(DEFAULT_DIARY_MARKER);
  const [draft, setDraft] = useState<DiaryMarker | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [offset, setOffset] = useState(0);
  const [picked, setPicked] = useState<{ title: string; runs: DayRun[] } | null>(null);
  const [dismissingSheet, setDismissingSheet] = useState(false);
  const [pendingWeek, setPendingWeek] = useState<string | null>(null);
  const [playingWeek, setPlayingWeek] = useState<string | null>(null);
  const celebratedWeek = useRef<string | null | undefined>(undefined);
  const strideElapsed = useSharedValue(0);
  const scrollView = useRef<ScrollView>(null);
  const calendarWeekRow = useRef<View>(null);
  const recentWeekRow = useRef<View>(null);
  const visibilityRequest = useRef(0);
  const invalidateVisibilityCheck = useCallback(() => { visibilityRequest.current++; }, []);

  useFocusEffect(useCallback(() => {
    let alive = true;
    let request = 0;
    // 보던 달은 유지한다. 상세에서 돌아와도 이번 달로 튀지 않는다.
    const markerReady = loadDiaryMarker().then(value => { if (alive) setMarker(value); });

    function refresh() {
      const readAt = new Date();
      setNow(readAt);
      if (!trackingEnabled) return;
      const currentRequest = ++request;
      void Tracking!.records().then(async result => {
        if (!alive || currentRequest !== request) return;
        const grouped = groupRunsByDay(result.records);
        setRuns(grouped);
        const achieved = achievedRunWeeks(grouped, readAt);
        const currentWeek = sundayOf(readAt);
        const previousWeek = new Date(currentWeek.getFullYear(), currentWeek.getMonth(), currentWeek.getDate() - 7);
        const latest = [dayKey(currentWeek), dayKey(previousWeek)].find(key => achieved.has(key));
        if (!latest) {
          setPendingWeek(null);
          return;
        }

        const [seen] = await Promise.all([
          celebratedWeek.current === undefined ? loadCelebratedDiaryWeek() : celebratedWeek.current,
          markerReady,
        ]);
        if (!alive || currentRequest !== request || AppState.currentState !== 'active') return;
        celebratedWeek.current = seen;
        setPendingWeek(!seen || latest > seen ? latest : null);
      }).catch(() => { /* 마지막으로 읽은 기록을 유지한다. */ });
    }

    refresh();
    const appStateListener = AppState.addEventListener('change', state => {
      if (state === 'active') refresh();
      else {
        request++;
        invalidateVisibilityCheck();
        setPendingWeek(null);
        setPlayingWeek(null);
      }
    });
    return () => {
      alive = false;
      appStateListener.remove();
      invalidateVisibilityCheck();
      setPendingWeek(null);
      setPlayingWeek(null);
    };
  }, [invalidateVisibilityCheck]));

  useEffect(() => {
    if (!playingWeek) return;
    strideElapsed.set(0);
    strideElapsed.set(withTiming(DIARY_STRIDE_DURATION_MS, {
      duration: DIARY_STRIDE_DURATION_MS,
      easing: Easing.linear,
      reduceMotion: ReduceMotion.System,
    }));
    const timeout = setTimeout(() => setPlayingWeek(null), DIARY_STRIDE_DURATION_MS);
    return () => {
      cancelAnimation(strideElapsed);
      clearTimeout(timeout);
    };
  }, [playingWeek, strideElapsed]);

  const shown = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  const year = shown.getFullYear(), month = shown.getMonth();
  const sheetObscuresDiary = draft !== null || picked !== null || dismissingSheet;
  const checkVisibleWeek = useCallback(() => {
    if (!pendingWeek || !isFocused || sheetObscuresDiary || AppState.currentState !== 'active') return;
    const currentRequest = ++visibilityRequest.current;
    scrollView.current?.getNativeScrollRef()?.measureInWindow((_x, top, _width, height) => {
      if (currentRequest !== visibilityRequest.current || height <= 0) return;
      for (const row of [calendarWeekRow.current, recentWeekRow.current]) {
        row?.measureInWindow((_rowX, rowTop, _rowWidth, rowHeight) => {
          if (currentRequest !== visibilityRequest.current || AppState.currentState !== 'active') return;
          if (rowHeight <= 0 || rowTop < top || rowTop + rowHeight > top + height) return;
          if (celebratedWeek.current && pendingWeek <= celebratedWeek.current) return;
          celebratedWeek.current = pendingWeek;
          setPendingWeek(null);
          setPlayingWeek(pendingWeek);
          void saveCelebratedDiaryWeek(pendingWeek).catch(() => { /* 이번 실행에서는 본 주를 기억한다. */ });
        });
      }
    });
  }, [pendingWeek, isFocused, sheetObscuresDiary]);

  useLayoutEffect(() => {
    const frame = requestAnimationFrame(checkVisibleWeek);
    return () => {
      cancelAnimationFrame(frame);
      invalidateVisibilityCheck();
    };
  }, [checkVisibleWeek, invalidateVisibilityCheck, year, month]);

  const cells = useMemo(() => monthCells(year, month), [year, month]);
  const stats = useMemo(() => monthStats(runs, year, month), [runs, year, month]);
  const weeks = useMemo(() => recentWeeks(runs, now), [runs, now]);
  const achieved = useMemo(() => achievedRunWeeks(runs, now), [runs, now]);
  const todayKey = dayKey(now);
  const rows: (typeof cells)[] = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));

  // 뛴 날을 누르면 기록이 하나일 때 바로 상세로, 둘 이상이면 목록 시트를 연다.
  const openDay = (key: string, date: Date) => {
    const entry = runs.get(key);
    if (!entry) return;
    if (entry.runs.length === 1) { router.push(`/internal-run/${entry.runs[0].id}`); return; }
    setPicked({ title: `${date.getMonth() + 1}월 ${date.getDate()}일`, runs: entry.runs });
  };
  const closeRunSheet = () => {
    setDismissingSheet(Platform.OS === 'ios');
    setPicked(null);
  };
  const openRun = (id: string) => { closeRunSheet(); router.push(`/internal-run/${id}`); };

  const closeMarkerSheet = () => {
    setDismissingSheet(Platform.OS === 'ios');
    quail.clear();
    setDraft(null);
  };
  const onSheetDismissed = () => setDismissingSheet(false);

  // `완료`를 눌러야만 저장한다. 그냥 닫으면 이전 선택을 유지한다.
  const confirm = () => {
    if (draft) { setMarker(draft); void saveDiaryMarker(draft).catch(() => { /* 이번 실행에서는 선택이 유지된다. */ }); }
    closeMarkerSheet();
  };

  return <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
    <ScrollView ref={scrollView} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}
      onLayout={checkVisibleWeek} onScroll={pendingWeek && !sheetObscuresDiary ? checkVisibleWeek : undefined} scrollEventThrottle={64}>
      <TabTitle title="다이어리" right={
        <Pressable onPress={() => setDraft(marker)} style={[styles.iconButton, styles.marker]} accessibilityRole="button" accessibilityLabel="달력 아이콘 바꾸기">
          <SymbolView name="slider.horizontal.3" size={20} tintColor={Colors.textMuted} />
        </Pressable>
      } />

      <View style={[styles.card, styles.summary]}>
        <Stat label="러닝한 날" value={`${stats.days}일`} />
        <View style={styles.divider} />
        <Stat label="총 거리" value={formatKm(stats.distance)} />
        <View style={styles.divider} />
        <Stat label="가장 길게" value={formatKm(stats.longest)} />
      </View>

      <View style={[styles.card, styles.calendar]}>
        <View style={styles.monthRow}>
          <Pressable onPress={() => setOffset(offset - 1)} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="이전 달">
            <SymbolView name="chevron.left" size={16} tintColor={Colors.textMuted} />
          </Pressable>
          <Text style={styles.month}>{year}년 {month + 1}월</Text>
          <Pressable onPress={() => setOffset(offset + 1)} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="다음 달">
            <SymbolView name="chevron.right" size={16} tintColor={Colors.textMuted} />
          </Pressable>
        </View>
        <View style={styles.weekRow}>{WEEKDAYS.map((name, column) => <Text key={name} style={[styles.weekday, weekendColor(column) && { color: weekendColor(column) }]}>{name}</Text>)}</View>
        {rows.map((row, index) => {
          const first = row.find(cell => cell !== null);
          const weekKey = dayKey(sundayOf(new Date(year, month, first?.day ?? 1)));
          const strideDays = achieved.get(weekKey);
          const motion = playingWeek === weekKey ? strideElapsed : undefined;
          const awaitingPlayback = pendingWeek === weekKey && row.some(cell => cell && strideDays?.includes(cell.key));
          return <View key={index} style={styles.weekRow} ref={awaitingPlayback ? calendarWeekRow : undefined}
            onLayout={awaitingPlayback ? checkVisibleWeek : undefined} collapsable={awaitingPlayback ? false : undefined}>
            {Array.from({ length: 7 }, (_, column) => {
              const cell = row[column] ?? null;
              if (!cell) return <View key={column} style={styles.cellSlot} />;
              const entry = runs.get(cell.key);
              const today = cell.key === todayKey;
              const order = strideDays?.indexOf(cell.key) ?? -1;
              const label = entry ? `${month + 1}월 ${cell.day}일, 러닝 ${formatKm(entry.distance)}` : today ? `${month + 1}월 ${cell.day}일, 오늘` : `${month + 1}월 ${cell.day}일, 쉬는 날`;
              return <View key={column} style={styles.cellSlot}>
                <Pressable disabled={!entry} onPress={() => openDay(cell.key, new Date(year, month, cell.day))} accessibilityRole={entry ? 'button' : undefined} accessibilityLabel={label} style={[styles.cell, weekendColor(column) && styles.cellWeekend]}>
                  <View style={today ? styles.todayCircle : styles.dayBox}>
                    <Text style={[styles.dayText, entry ? styles.dayRun : styles.dayRest, today && styles.dayToday]}>{cell.day}</Text>
                  </View>
                  {entry ? <View style={styles.glow}>
                    {order >= 0
                      ? <DiaryStrideMarker marker={marker} size={24} order={order} elapsed={motion} />
                      : <DiaryMarkerIcon marker={marker} size={24} />}
                  </View> : null}
                </Pressable>
              </View>;
            })}
          </View>;
        })}
      </View>

      <View style={[styles.card, styles.weeks]}>
        <Text style={styles.cardTitle}>최근 4주</Text>
        <View style={styles.weekLine}>
          <View style={styles.weekLabel} />
          <View style={styles.weekDays}>{WEEKDAYS.map((name, column) => <Text key={name} style={[styles.weekdaySmall, weekendColor(column) && { color: weekendColor(column) }]}>{name}</Text>)}</View>
          <View style={styles.weekKm} />
        </View>
        {weeks.map(week => {
          const strideDays = achieved.get(week.key);
          const motion = playingWeek === week.key ? strideElapsed : undefined;
          const awaitingPlayback = pendingWeek === week.key && strideDays !== undefined;
          return <View key={week.key} style={styles.weekLine} ref={awaitingPlayback ? recentWeekRow : undefined}
            onLayout={awaitingPlayback ? checkVisibleWeek : undefined} collapsable={awaitingPlayback ? false : undefined}>
            {strideDays ? <View pointerEvents="none" style={styles.weekAchieved} /> : null}
            <Text style={styles.weekLabel} accessibilityLabel={strideDays ? `${week.label}, 주간 러닝 달성` : undefined}>{week.label}</Text>
            <View style={styles.weekDays}>
              {week.days.map(day => {
                const order = strideDays?.indexOf(day.key) ?? -1;
                return <Pressable key={day.key} style={styles.weekDay} disabled={day.state !== 'run'} onPress={() => openDay(day.key, day.date)}
                  accessibilityRole={day.state === 'run' ? 'button' : undefined} accessibilityLabel={`${day.date.getMonth() + 1}월 ${day.date.getDate()}일, ${day.state === 'run' ? '러닝' : day.state === 'today' ? '오늘' : day.state === 'future' ? '아직 오지 않음' : '쉬는 날'}`}>
                  {order >= 0 ? <DiaryStrideMarker marker={marker} size={22} order={order} elapsed={motion} />
                    : day.state === 'run' ? <DiaryMarkerIcon marker={marker} size={22} />
                      : day.state === 'today' ? <View style={styles.todayRing} />
                        : day.state === 'future' ? <View style={styles.futureDot} /> : <View style={styles.restRing} />}
                </Pressable>;
              })}
            </View>
            <Text style={styles.weekKm}>{formatKm(week.distance)}</Text>
          </View>;
        })}
      </View>
    </ScrollView>

    {/* 창을 연 채 초대 링크로 다른 화면이 열리면 그 화면을 가리지 않게 감춘다 */}
    <Modal visible={draft !== null && isFocused} transparent animationType="slide" onRequestClose={closeMarkerSheet} onDismiss={onSheetDismissed}>
      <Pressable style={styles.backdrop} onPress={closeMarkerSheet} accessibilityLabel="닫기" />
      <View style={styles.sheet}>
        <View style={styles.handle} />
        <Text style={styles.sheetTitle}>달력 아이콘</Text>
        <Text style={styles.sheetHint}>러닝한 날에 표시될 모양을 골라 주세요</Text>
        <View style={styles.options}>
          {(['quail', 'person'] as const).map(kind => {
            const selected = draft === kind;
            return <Pressable key={kind} onPress={() => setDraft(kind)} accessibilityRole="button" accessibilityState={{ selected }}
              style={[styles.option, selected && styles.optionSelected]}>
              <DiaryMarkerIcon marker={kind} size={56} color={selected ? Colors.accent : Colors.textMuted} />
              <Text style={[styles.optionText, !selected && { color: Colors.textMuted }]}>{MARKER_NAMES[kind]}</Text>
            </Pressable>;
          })}
        </View>
        <View style={styles.preview}>
          <Text style={styles.previewLabel}>미리보기</Text>
          <View style={styles.previewRow}>
            {[true, false, true, true, false, true, false].map((run, index) => {
              if (!run || !draft) return <View key={index} style={styles.restRing} />;
              if (draft !== 'quail') return <DiaryMarkerIcon key={index} marker={draft} size={24} />;
              return <Pressable key={index} accessibilityRole="button" accessibilityLabel={`${WEEKDAYS[index]}요일 미리보기 메추리`}
                hitSlop={10} onPress={() => { void quail.find('diary'); }}>
                <DiaryMarkerIcon marker={draft} size={24} />
              </Pressable>;
            })}
          </View>
        </View>
        <Pressable onPress={confirm} style={styles.done} accessibilityRole="button"><Text style={styles.doneText}>완료</Text></Pressable>
      </View>
      <BottomToast toast={quail.toast} onHide={quail.hide} bottomOffset={DONE_HEIGHT} />
    </Modal>

    <Modal visible={picked !== null && isFocused} transparent animationType="slide" onRequestClose={closeRunSheet} onDismiss={onSheetDismissed}>
      <Pressable style={styles.backdrop} onPress={closeRunSheet} accessibilityLabel="닫기" />
      <View style={styles.sheet}>
        <View style={styles.handle} />
        <Text style={styles.sheetTitle}>{picked?.title} 러닝</Text>
        <View style={styles.runList}>
          {picked?.runs.map(item => <Pressable key={item.id} onPress={() => openRun(item.id)} accessibilityRole="button"
            accessibilityLabel={`${formatClock(item.started)} 시작, ${formatKm(item.distance)}, ${formatDuration(item.duration)}`} style={styles.runRow}>
            <Text style={styles.runClock}>{formatClock(item.started)}</Text>
            <Text style={styles.runDistance}>{formatKm(item.distance)}</Text>
            <Text style={styles.runDuration}>{formatDuration(item.duration)}</Text>
            <SymbolView name="chevron.right" size={14} tintColor={Colors.textMuted} />
          </Pressable>)}
        </View>
      </View>
    </Modal>
  </SafeAreaView>;
}

function Stat({ label, value }: { label: string; value: string }) {
  return <View style={styles.stat}><Text style={styles.statLabel}>{label}</Text><Text style={styles.statValue}>{value}</Text></View>;
}

const card = { backgroundColor: Colors.bgCard, borderColor: Colors.border, borderWidth: 1, borderRadius: Radius.card } as const;
const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.bg },
  content: { paddingHorizontal: Spacing.md, paddingBottom: Spacing.lg, gap: 12 },
  /** 오른쪽 끝의 아이콘이 카드 가장자리와 맞게 */
  marker: { marginRight: -12 },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  card,
  summary: { flexDirection: 'row', paddingVertical: 12 },
  stat: { flex: 1, alignItems: 'center' },
  divider: { width: 1, backgroundColor: Colors.border },
  statLabel: { color: Colors.textMuted, fontFamily: Fonts.sans, fontSize: FontSize.note },
  statValue: { color: Colors.text, fontFamily: Fonts.sansBold, fontSize: FontSize.group, marginTop: 2, fontVariant: ['tabular-nums'] },
  calendar: { paddingHorizontal: 12, paddingTop: 8, paddingBottom: 12 },
  monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  month: { color: Colors.text, fontFamily: Fonts.sansBold, fontSize: FontSize.name },
  weekRow: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', height: 24, lineHeight: 24, color: Colors.textMuted, fontFamily: Fonts.sans, fontSize: FontSize.note },
  cellSlot: { flex: 1, height: 60, padding: 1.5 },
  cell: { flex: 1, alignItems: 'center', paddingTop: 3, gap: 2, borderRadius: 11, borderWidth: StyleSheet.hairlineWidth, borderColor: Colors.border, backgroundColor: Colors.bg },
  dayBox: { height: 24, alignItems: 'center', justifyContent: 'center' },
  todayCircle: { width: 24, height: 24, borderRadius: 12, backgroundColor: Colors.accent, alignItems: 'center', justifyContent: 'center' },
  dayText: { fontFamily: Fonts.mono, fontSize: FontSize.note },
  dayRun: { color: Colors.text },
  dayRest: { color: Colors.textMuted },
  dayToday: { color: Colors.accentText },
  cellWeekend: { backgroundColor: Colors.weekendFill },
  glow: { shadowColor: Colors.accent, shadowOpacity: 0.6, shadowRadius: 5, shadowOffset: { width: 0, height: 0 } },
  // 달력과 32 떨어지게 한다(diary §2). 나머지 간격은 content의 gap이다
  weeks: { marginTop: 32 - 12, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 8 },
  cardTitle: { color: Colors.text, fontFamily: Fonts.sansBold, fontSize: FontSize.name, marginBottom: 6 },
  weekLine: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 42 },
  weekAchieved: { position: 'absolute', left: -8, right: -8, top: 2, bottom: 2, borderWidth: 1, borderColor: 'rgba(255,90,43,0.28)', borderRadius: 8 },
  weekLabel: { width: 60, color: Colors.text, fontFamily: Fonts.sans, fontSize: FontSize.note },
  weekDays: { flex: 1, flexDirection: 'row' },
  weekdaySmall: { flex: 1, textAlign: 'center', color: Colors.textMuted, fontFamily: Fonts.sans, fontSize: FontSize.note },
  weekDay: { flex: 1, height: 42, alignItems: 'center', justifyContent: 'center' },
  weekKm: { width: 58, textAlign: 'right', color: Colors.textMuted, fontFamily: Fonts.sans, fontSize: FontSize.note, fontVariant: ['tabular-nums'] },
  restRing: { width: 12, height: 12, borderRadius: 6, borderWidth: 1.5, borderColor: Colors.borderStrong },
  todayRing: { width: 16, height: 16, borderRadius: 8, borderWidth: 1.5, borderColor: Colors.accent },
  futureDot: { width: 4, height: 4, borderRadius: 2, backgroundColor: Colors.borderStrong },
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)' },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: Colors.bgCard, borderTopWidth: 1, borderColor: Colors.border, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: Spacing.md, paddingTop: 10, paddingBottom: 34 },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: Colors.borderStrong, marginBottom: 18 },
  sheetTitle: { color: Colors.text, fontFamily: Fonts.sansBold, fontSize: FontSize.name },
  sheetHint: { color: Colors.textMuted, fontFamily: Fonts.sans, fontSize: FontSize.note, marginTop: 4 },
  options: { flexDirection: 'row', gap: 12, marginTop: 18 },
  option: { flex: 1, height: 132, borderRadius: Radius.card, backgroundColor: Colors.bg, borderWidth: 1, borderColor: Colors.border, alignItems: 'center', justifyContent: 'center', gap: 10 },
  optionSelected: { borderColor: Colors.accent, borderWidth: 1.5, backgroundColor: 'rgba(255,90,43,0.08)' },
  optionText: { color: Colors.text, fontFamily: Fonts.sansBold, fontSize: FontSize.body },
  preview: { marginTop: 14, padding: 14, borderRadius: 16, backgroundColor: Colors.bg, borderWidth: 1, borderColor: Colors.border },
  previewLabel: { color: Colors.textMuted, fontFamily: Fonts.sans, fontSize: FontSize.note },
  previewRow: { flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center', height: 40, marginTop: 6 },
  runList: { marginTop: 16, gap: 8 },
  runRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 16, borderRadius: 16, backgroundColor: Colors.bg, borderWidth: 1, borderColor: Colors.border },
  runClock: { width: 52, color: Colors.text, fontFamily: Fonts.mono, fontSize: 14 },
  runDistance: { flex: 1, color: Colors.text, fontFamily: Fonts.mono, fontSize: 16 },
  runDuration: { color: Colors.textMuted, fontFamily: Fonts.sans, fontSize: FontSize.note },
  done: { height: DONE_HEIGHT, marginTop: 16, borderRadius: 16, backgroundColor: Colors.accent, alignItems: 'center', justifyContent: 'center' },
  doneText: { color: Colors.accentText, fontFamily: Fonts.sansBold, fontSize: FontSize.name },
});
