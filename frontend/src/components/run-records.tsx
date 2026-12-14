import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { memo, useEffect, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { RunSheet } from '@/components/run-measurement';
import { Colors, Fonts } from '@/constants/theme';
import {
  compareLatest, comparePeriod, groupByMonth, heartChange, inPeriod, paceChange, periodLabel, periodOptions, previousLabel,
  recordDate, recordShapeKey, recordShapePath, runHeart, runPaceSeconds, shapePoints, type RecordPeriod,
} from '@/lib/run-records';
import { runPace, runStatus, runTime } from '@/lib/tracking-display';
import { Tracking, type RunSummary } from '../../modules/run-tracking/src/RunTracking';

// FRD: internal-run-tracking §1-3 러닝 탭의 측정과 기록

export type RunTab = 'measure' | 'records';

/** 준비 화면 위에 붙는 측정 | 기록 탭. 화면을 바꾸지 않고 같은 스크롤 안에서 이동한다. */
export function RunRecordTabs({ active, onSelect, onLayout }: { active: RunTab; onSelect: (tab: RunTab) => void; onLayout?: (event: LayoutChangeEvent) => void }) {
  return <View onLayout={onLayout} style={ui.tabsWrap}>
    <View accessibilityRole="tablist" style={ui.tabs}>
      {(['measure', 'records'] as const).map(tab => <Pressable key={tab} accessibilityRole="tab" accessibilityState={{ selected: active === tab }} onPress={() => onSelect(tab)} style={[ui.tab, active === tab && ui.tabActive]}>
        <Text style={[ui.tabText, active === tab && ui.tabTextActive]}>{tab === 'measure' ? '측정' : '기록'}</Text>
      </Pressable>)}
    </View>
  </View>;
}

export type ConnectionTone = 'ready' | 'pending' | 'off' | 'attention';
export type ConnectionItem = { title: string; status: string; tone: ConnectionTone; symbol: SymbolViewProps['name']; onPress?: () => void };

/** GPS, 워치, 건강 앱을 세 칸 카드 한 장으로. 칸마다 아이콘, 이름, 상태 한 단어. */
export function RunConnectionCard({ items }: { items: ConnectionItem[] }) {
  return <View style={ui.connections}>
    {items.map((item, index) => {
      const tint = item.tone === 'ready' || item.tone === 'pending' ? Colors.accent : item.tone === 'attention' ? Colors.text : Colors.textMuted;
      return <Pressable key={item.title} accessibilityRole="button" accessibilityLabel={`${item.title}, ${item.status}`} disabled={!item.onPress} onPress={item.onPress} style={({ pressed }) => [ui.connection, index > 0 && ui.connectionDivider, pressed && { opacity: 0.7 }]}>
        <View style={ui.connectionTitleRow}>
          <SymbolView name={item.symbol} size={14} tintColor={tint} />
          <Text style={ui.connectionTitle}>{item.title}</Text>
        </View>
        <Text numberOfLines={1} style={[ui.connectionStatus, { color: item.tone === 'ready' ? Colors.accent : item.tone === 'attention' ? Colors.text : Colors.textMuted }]}>{item.status}</Text>
      </Pressable>;
    })}
  </View>;
}

// 목록의 작은 경로 모양. 네이티브 routeShape가 메인 큐 밖에서 원본을 읽어 줄인 좌표를 준다.
// 한 번에 하나씩 읽고, 이어 달려 상태나 거리가 바뀌면 키가 달라져 다시 읽는다.
// 실패는 기억하지 않아서 줄이 다시 그려질 때 다시 시도한다. routeShape가 없는 빌드는 아이콘만 둔다.
const SHAPE_POINTS = 120;
const shapes = new Map<string, string>();
let shapeQueue: Promise<void> = Promise.resolve();
function useRecordShape(run: RunSummary): string | null {
  const key = recordShapeKey(run);
  const id = run.id;
  // 모양은 상태로 들고 있는다. 렌더 중에 모듈의 Map을 읽으면 React Compiler가 key 기준으로 그 값을 기억해서,
  // 읽기가 끝나 다시 그려도 처음의 빈 값이 남는다(시뮬레이터에서 확인, 2026-12-08).
  const [shape, setShape] = useState(() => (shapes.has(key) ? { key, path: shapes.get(key)! } : null));
  useEffect(() => {
    if (!shapes.has(key) && !Tracking?.routeShape) return;
    let alive = true;
    shapeQueue = shapeQueue.then(async () => {
      // 차례가 오기 전에 화면에서 빠진 줄은 읽지 않는다.
      if (!alive) return;
      if (!shapes.has(key)) {
        try { shapes.set(key, recordShapePath(shapePoints(await Tracking!.routeShape!(id, SHAPE_POINTS)))); } catch { return; }
      }
      if (alive) setShape({ key, path: shapes.get(key) ?? '' });
    });
    return () => { alive = false; };
  }, [id, key]);
  return shape?.key === key ? shape.path : null;
}

function Stat({ symbol, value, tint = Colors.textMuted, muted = false }: { symbol: SymbolViewProps['name']; value: string; tint?: string; muted?: boolean }) {
  return <View style={ui.stat}><SymbolView name={symbol} size={12} tintColor={tint} /><Text style={[ui.statValue, muted && { color: Colors.textMuted }]}>{value}</Text></View>;
}

type RowProps = { run: RunSummary; busy: boolean; onOpen: (id: string) => void; onRecover: (id: string) => void };
// 러닝 화면은 1초마다 상태를 받아 다시 그려지고, 기록 배열은 15초마다 새로 온다.
// 줄은 보이는 값이 바뀔 때만 다시 그린다. onOpen, onRecover는 id만 받아 같은 일을 하므로 비교하지 않는다.
const sameRow = (a: RowProps, b: RowProps) => a.busy === b.busy && a.run.id === b.run.id && a.run.status === b.run.status && a.run.started === b.run.started
  && a.run.distance === b.run.distance && a.run.duration === b.run.duration && a.run.averagePace === b.run.averagePace && a.run.averageHeartRate === b.run.averageHeartRate;
const RecordRow = memo(function RecordRow({ run, busy, onOpen, onRecover }: RowProps) {
  const shape = useRecordShape(run);
  const pace = runPaceSeconds(run);
  const heart = runHeart(run);
  const km = (run.distance / 1000).toFixed(2);
  const done = run.status === 'completed';
  const label = [recordDate(run), done ? null : runStatus[run.status], `${km}킬로미터`, `평균 페이스 ${runPace(pace)}`, `평균 심박 ${heart ? Math.round(heart) : '없음'}`, `시간 ${runTime(run.duration)}`].filter(Boolean).join(', ');
  return <View>
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => onOpen(run.id)} style={({ pressed }) => [ui.row, pressed && { opacity: 0.7 }]}>
      <View style={ui.thumb}>
        {shape ? <Svg width={44} height={44}><Path d={shape} stroke={Colors.accent} strokeWidth={2.5} fill="none" strokeLinecap="round" strokeLinejoin="round" /></Svg> : <SymbolView name="figure.run" size={18} tintColor={Colors.textMuted} />}
      </View>
      <View style={ui.rowBody}>
        <View style={ui.rowTop}>
          <Text style={ui.km}>{km}<Text style={ui.kmUnit}> km</Text></Text>
          <Text style={ui.date}>{done ? '' : <Text style={{ color: Colors.accent }}>{runStatus[run.status]}  </Text>}{recordDate(run)}</Text>
        </View>
        <View style={ui.stats}>
          <Stat symbol="gauge.with.needle" value={runPace(pace)} />
          <Stat symbol={heart ? 'heart.fill' : 'heart'} tint={heart ? Colors.accent : Colors.textMuted} value={heart ? String(Math.round(heart)) : '-'} muted={!heart} />
          <Stat symbol="stopwatch" value={runTime(run.duration)} />
        </View>
      </View>
    </Pressable>
    {!done ? <Pressable accessibilityRole="button" disabled={busy} onPress={() => onRecover(run.id)} style={ui.recover}><Text style={ui.recoverText}>중단된 러닝으로 돌아가기</Text></Pressable> : null}
  </View>;
}, sameRow);

function Change({ change }: { change: { text: string; better: boolean } | null }) {
  return change ? <Text style={[ui.change, change.better && { color: Colors.accent }]}>{change.text}</Text> : null;
}

function RecordSummary({ records, period }: { records: RunSummary[]; period: RecordPeriod }) {
  let title: string, caption: string, distance: number, pace: number | null, heart: number | null, paceDelta: number | null, heartDelta: number | null;
  if (period.kind === 'all') {
    const latest = compareLatest(records);
    if (!latest.latest) return null;
    title = '최근 러닝';
    caption = latest.pace != null || latest.heart != null ? '직전 기록과 비교' : recordDate(latest.latest);
    distance = latest.latest.distance; pace = runPaceSeconds(latest.latest); heart = runHeart(latest.latest);
    paceDelta = latest.pace; heartDelta = latest.heart;
  } else {
    const result = comparePeriod(records, period);
    const before = previousLabel(period);
    title = periodLabel(period);
    caption = `${result.stats.count}번${result.previous && before ? ` · ${before}과 비교` : ''}`;
    distance = result.stats.distance; pace = result.stats.pace; heart = result.stats.heart;
    paceDelta = result.pace; heartDelta = result.heart;
  }
  return <View style={ui.summary} accessible accessibilityLabel={[title, caption, `${(distance / 1000).toFixed(2)}킬로미터`, `평균 페이스 ${runPace(pace)} ${paceChange(paceDelta)?.text ?? ''}`, `평균 심박 ${heart ? Math.round(heart) : '없음'} ${heartChange(heartDelta)?.text ?? ''}`].join(', ')}>
    <View style={ui.summaryHead}><Text style={ui.summaryTitle}>{title}</Text><Text style={ui.summaryCaption}>{caption}</Text></View>
    <View style={ui.summaryBody}>
      <Text style={ui.summaryKm}>{(distance / 1000).toFixed(2)}<Text style={ui.summaryUnit}> km</Text></Text>
      <View style={ui.summaryStats}>
        <View style={ui.summaryStat}><SymbolView name="gauge.with.needle" size={13} tintColor={Colors.textMuted} /><Text style={ui.summaryValue}>{runPace(pace)}</Text><Change change={paceChange(paceDelta)} /></View>
        <View style={ui.summaryStat}><SymbolView name={heart ? 'heart.fill' : 'heart'} size={13} tintColor={heart ? Colors.accent : Colors.textMuted} /><Text style={ui.summaryValue}>{heart ? Math.round(heart) : '-'}</Text><Change change={heartChange(heartDelta)} /></View>
      </View>
    </View>
  </View>;
}

type SectionProps = {
  records: RunSummary[]; damaged: string[]; period: RecordPeriod; monthLimit: number; busy: boolean; minHeight: number;
  onLayout: (event: LayoutChangeEvent) => void; onOpen: (id: string) => void; onRecover: (id: string) => void;
  onPeriod: () => void; onClearPeriod: () => void; damagedNotice: (id: string) => ReactNode;
};
// 기록 부분도 값이 바뀔 때만 다시 그린다. 함수 속성은 화면이 매번 새로 만들지만 하는 일은 같다.
const sameSection = (a: SectionProps, b: SectionProps) => (Object.keys(b) as (keyof SectionProps)[]).every(key => typeof b[key] === 'function' || Object.is(a[key], b[key]));
/** 준비 화면 아래에 이어지는 기록. 전체 보기는 몇 달씩 이어 붙이고, 기간을 고르면 그 기간을 한 번에 보여 준다. */
export const RunRecordsSection = memo(function RunRecordsSection({ records, damaged, period, monthLimit, busy, minHeight, onLayout, onOpen, onRecover, onPeriod, onClearPeriod, damagedNotice }: SectionProps) {
  const groups = groupByMonth(records.filter(run => inPeriod(run, period)));
  const shown = period.kind === 'all' ? groups.slice(0, monthLimit) : groups;
  const filtered = period.kind !== 'all';
  return <View onLayout={onLayout} style={[ui.section, { minHeight }]}>
    <View style={ui.sectionHead}>
      <Text accessibilityRole="header" style={ui.sectionTitle}>기록</Text>
      {records.length ? <View style={ui.periodRow}>
        <Pressable accessibilityRole="button" accessibilityLabel={`기간 고르기, 지금 ${periodLabel(period)}`} onPress={onPeriod} style={ui.periodButton}>
          <Text style={ui.periodText}>{periodLabel(period)}</Text><SymbolView name="chevron.down" size={11} tintColor={Colors.textMuted} />
        </Pressable>
        {filtered ? <Pressable accessibilityRole="button" accessibilityLabel="전체 기록 보기" onPress={onClearPeriod} style={ui.clear}><SymbolView name="xmark" size={13} tintColor={Colors.textMuted} /></Pressable> : null}
      </View> : null}
    </View>
    <RecordSummary records={records} period={period} />
    {shown.map(group => <View key={group.key}>
      <Text style={ui.groupTitle}>{group.title}</Text>
      {group.runs.map(run => <RecordRow key={run.id} run={run} busy={busy} onOpen={onOpen} onRecover={onRecover} />)}
    </View>)}
    {damaged.map(id => <View key={id}>{damagedNotice(id)}</View>)}
    {!records.length && !damaged.length ? <Text style={ui.empty}>첫 러닝을 마치면 여기에 남아요.</Text> : null}
    {period.kind === 'all' && groups.length && shown.length >= groups.length ? <Text style={ui.end}>여기가 첫 기록이에요</Text> : null}
  </View>;
}, sameSection);

/** 기간 시트. 열 때마다 새로 그려서 지금 고른 기간의 연도에서 시작한다. */
export function RecordPeriodSheet({ visible, records, period, onSelect, onClose }: { visible: boolean; records: RunSummary[]; period: RecordPeriod; onSelect: (period: RecordPeriod) => void; onClose: () => void }) {
  const options = periodOptions(records);
  const [tab, setTab] = useState<'month' | 'year'>(period.kind === 'year' ? 'year' : 'month');
  const [year, setYear] = useState(period.kind === 'all' ? options[0]?.year ?? new Date().getFullYear() : period.year);
  const index = options.findIndex(option => option.year === year);
  const months = options[index]?.months ?? Array<number>(12).fill(0);
  return <RunSheet visible={visible} title="기간" onClose={onClose}>
    <Pressable accessibilityRole="button" accessibilityState={{ selected: period.kind === 'all' }} onPress={() => onSelect({ kind: 'all' })} style={[ui.option, period.kind === 'all' && ui.optionSelected]}>
      <Text style={ui.optionText}>전체 기록</Text><Text style={ui.optionCount}>{options.reduce((sum, option) => sum + option.count, 0)}번</Text>
    </Pressable>
    <View accessibilityRole="tablist" style={ui.sheetTabs}>
      {(['month', 'year'] as const).map(key => <Pressable key={key} accessibilityRole="tab" accessibilityState={{ selected: tab === key }} onPress={() => setTab(key)} style={[ui.sheetTab, tab === key && ui.tabActive]}>
        <Text style={[ui.tabText, tab === key && ui.tabTextActive]}>{key === 'month' ? '월' : '연도'}</Text>
      </Pressable>)}
    </View>
    {tab === 'month' ? <View style={{ gap: 10 }}>
      <View style={ui.yearStepper}>
        <Pressable accessibilityRole="button" accessibilityLabel="이전 연도" disabled={index < 0 || index >= options.length - 1} onPress={() => setYear(options[index + 1].year)} style={ui.stepper}><SymbolView name="chevron.left" size={15} tintColor={index >= 0 && index < options.length - 1 ? Colors.text : Colors.border} /></Pressable>
        <Text style={ui.yearLabel}>{year}년</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="다음 연도" disabled={index <= 0} onPress={() => setYear(options[index - 1].year)} style={ui.stepper}><SymbolView name="chevron.right" size={15} tintColor={index > 0 ? Colors.text : Colors.border} /></Pressable>
      </View>
      <View style={ui.monthGrid}>
        {months.map((count, m) => {
          const selected = period.kind === 'month' && period.year === year && period.month === m + 1;
          return <Pressable key={m} accessibilityRole="button" accessibilityLabel={`${year}년 ${m + 1}월${count ? `, ${count}번` : ', 기록 없음'}`} accessibilityState={{ disabled: !count, selected }} disabled={!count} onPress={() => onSelect({ kind: 'month', year, month: m + 1 })} style={[ui.month, selected && ui.optionSelected]}>
            <Text style={[ui.monthText, !count && { color: Colors.border }]}>{m + 1}월</Text>
            <Text style={ui.optionCount}>{count ? `${count}번` : ' '}</Text>
          </Pressable>;
        })}
      </View>
    </View> : <View style={{ gap: 8 }}>
      {options.map(option => <Pressable key={option.year} accessibilityRole="button" accessibilityState={{ selected: period.kind === 'year' && period.year === option.year }} onPress={() => onSelect({ kind: 'year', year: option.year })} style={[ui.option, period.kind === 'year' && period.year === option.year && ui.optionSelected]}>
        <Text style={ui.optionText}>{option.year}년</Text><Text style={ui.optionCount}>{option.count}번</Text>
      </Pressable>)}
    </View>}
  </RunSheet>;
}

const ui = StyleSheet.create({
  tabsWrap: { marginHorizontal: -24, paddingHorizontal: 24, paddingVertical: 8, backgroundColor: Colors.bg },
  tabs: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: 14, backgroundColor: Colors.bgCard, borderWidth: 1, borderColor: Colors.border },
  tab: { flex: 1, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  tabActive: { backgroundColor: '#2C323A' },
  tabText: { color: Colors.textMuted, fontFamily: Fonts.sans, fontSize: 15 },
  tabTextActive: { color: Colors.text },
  connections: { flexDirection: 'row', borderRadius: 18, backgroundColor: Colors.bgCard, borderWidth: 1, borderColor: Colors.border },
  connection: { flex: 1, minHeight: 68, paddingVertical: 10, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', gap: 5 },
  connectionDivider: { borderLeftWidth: 1, borderLeftColor: Colors.border },
  connectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  connectionTitle: { color: Colors.text, fontFamily: Fonts.sans, fontSize: 14 },
  connectionStatus: { fontFamily: Fonts.sans, fontSize: 12 },
  section: { gap: 14, paddingTop: 14 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 },
  sectionTitle: { color: Colors.text, fontFamily: Fonts.sansBold, fontSize: 20 },
  periodRow: { flexDirection: 'row', alignItems: 'center' },
  periodButton: { height: 44, paddingLeft: 10, paddingRight: 2, flexDirection: 'row', alignItems: 'center', gap: 4 },
  periodText: { color: Colors.textMuted, fontFamily: Fonts.sans, fontSize: 14 },
  clear: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  summary: { padding: 16, gap: 10, borderRadius: 18, backgroundColor: Colors.bgCard, borderWidth: 1, borderColor: Colors.border },
  summaryHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  summaryTitle: { color: Colors.text, fontFamily: Fonts.sansBold, fontSize: 15 },
  summaryCaption: { color: Colors.textMuted, fontFamily: Fonts.sans, fontSize: 12, flexShrink: 1, textAlign: 'right' },
  summaryBody: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 },
  summaryKm: { color: Colors.text, fontFamily: Fonts.sansBold, fontSize: 28, fontVariant: ['tabular-nums'] },
  summaryUnit: { color: Colors.textMuted, fontFamily: Fonts.sans, fontSize: 14 },
  summaryStats: { alignItems: 'flex-end', gap: 6 },
  summaryStat: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  summaryValue: { color: Colors.text, fontFamily: Fonts.sansBold, fontSize: 16, fontVariant: ['tabular-nums'] },
  change: { color: Colors.textMuted, fontFamily: Fonts.sans, fontSize: 12 },
  groupTitle: { color: Colors.textMuted, fontFamily: Fonts.sans, fontSize: 14, paddingTop: 8, paddingBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 72, borderBottomWidth: 1, borderBottomColor: Colors.border },
  thumb: { width: 44, height: 44, borderRadius: 12, backgroundColor: Colors.bgCard, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  rowBody: { flex: 1, minWidth: 0, gap: 5 },
  rowTop: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  km: { color: Colors.text, fontFamily: Fonts.sansBold, fontSize: 18, fontVariant: ['tabular-nums'] },
  kmUnit: { color: Colors.textMuted, fontFamily: Fonts.sans, fontSize: 12 },
  date: { color: Colors.textMuted, fontFamily: Fonts.sans, fontSize: 12 },
  stats: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  stat: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  statValue: { color: Colors.text, fontFamily: Fonts.sans, fontSize: 14, fontVariant: ['tabular-nums'] },
  recover: { paddingVertical: 10 },
  recoverText: { color: Colors.accent, fontFamily: Fonts.sans, fontSize: 13 },
  empty: { color: Colors.textMuted, fontFamily: Fonts.sans, fontSize: 13, paddingVertical: 12 },
  end: { color: Colors.textMuted, fontFamily: Fonts.sans, fontSize: 13, textAlign: 'center', paddingVertical: 12 },
  option: { minHeight: 52, paddingHorizontal: 14, borderRadius: 12, backgroundColor: Colors.bg, borderWidth: 1.5, borderColor: Colors.border, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  optionSelected: { borderColor: Colors.accent },
  optionText: { color: Colors.text, fontFamily: Fonts.sans, fontSize: 15 },
  optionCount: { color: Colors.textMuted, fontFamily: Fonts.sans, fontSize: 12 },
  sheetTabs: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: 12, backgroundColor: Colors.bg },
  sheetTab: { flex: 1, height: 36, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  yearStepper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stepper: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  yearLabel: { color: Colors.text, fontFamily: Fonts.sansBold, fontSize: 16 },
  monthGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  month: { flexBasis: '22%', flexGrow: 1, height: 54, borderRadius: 12, backgroundColor: Colors.bg, borderWidth: 1.5, borderColor: Colors.border, alignItems: 'center', justifyContent: 'center', gap: 2 },
  monthText: { color: Colors.text, fontFamily: Fonts.sans, fontSize: 14 },
});
