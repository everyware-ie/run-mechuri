import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { memo, useEffect, useState, type ReactNode } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { RunSheet } from '@/components/run-measurement';
import { Colors, FontSize, Fonts } from '@/constants/theme';
import {
  compareLatest, comparePeriod, groupRecords, groupTotal, heartChange, paceChange, periodLabel, periodOptions, previousLabel,
  recordDate, recordShapeKey, recordShapePath, runHeart, runPaceSeconds, samePeriod, shapePoints, type RecordGroup, type RecordPeriod,
} from '@/lib/run-records';
import { runPace, runStatus, runTime } from '@/lib/tracking-display';
import { Tracking, type RunSummary } from '../../modules/run-tracking/src/RunTracking';

// FRD: internal-run-tracking §1-3 러닝 탭의 측정과 기록

export type RunTab = 'measure' | 'records';

/** 러닝 탭 맨 위의 측정 | 기록. 누르면 화면이 바뀐다. */
export function RunRecordTabs({ active, onSelect }: { active: RunTab; onSelect: (tab: RunTab) => void }) {
  return <View accessibilityRole="tablist" style={ui.tabs}>
    {(['measure', 'records'] as const).map(tab => <Pressable key={tab} accessibilityRole="tab" accessibilityState={{ selected: active === tab }} onPress={() => onSelect(tab)} style={[ui.tab, active === tab && ui.tabActive]}>
      <Text style={[ui.tabText, active === tab && ui.tabTextActive]}>{tab === 'measure' ? '측정' : '기록'}</Text>
    </Pressable>)}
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
          <SymbolView name={item.symbol} size={18} tintColor={tint} />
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
  return <View style={ui.stat}><SymbolView name={symbol} size={14} tintColor={tint} /><Text style={[ui.statValue, muted && { color: Colors.textMuted }]}>{value}</Text></View>;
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
        {shape ? <Svg width={50} height={50} viewBox="0 0 44 44"><Path d={shape} stroke={Colors.accent} strokeWidth={2.5} fill="none" strokeLinecap="round" strokeLinejoin="round" /></Svg> : <SymbolView name="figure.run" size={18} tintColor={Colors.textMuted} />}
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
  return change ? <Text style={[ui.change, change.better && { color: Colors.accentSoftText }]}>{change.text}</Text> : null;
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

type ListProps = {
  records: RunSummary[]; damaged: string[]; period: RecordPeriod; busy: boolean; now: Date;
  onOpen: (id: string) => void; onRecover: (id: string) => void;
  onPeriod: () => void; onClearPeriod: () => void; damagedNotice: (id: string) => ReactNode;
};
type ListRow = { type: 'group'; group: RecordGroup } | { type: 'run'; run: RunSummary } | { type: 'damaged'; id: string } | { type: 'empty' } | { type: 'end' };
const rowKey = (row: ListRow) => row.type === 'group' ? `group:${row.group.key}` : row.type === 'run' ? row.run.id : row.type === 'damaged' ? `damaged:${row.id}` : row.type;
// 기록 부분도 값이 바뀔 때만 다시 그린다. 함수 속성은 화면이 매번 새로 만들지만 하는 일은 같다.
const sameList = (a: ListProps, b: ListProps) => (Object.keys(b) as (keyof ListProps)[]).every(key => typeof b[key] === 'function' || Object.is(a[key], b[key]));
/** 러닝 탭의 기록. 최근 4주는 주마다, 그 앞은 달마다 묶고, 내려가면 이어서 그린다. */
export const RunRecordsList = memo(function RunRecordsList({ records, damaged, period, busy, now, onOpen, onRecover, onPeriod, onClearPeriod, damagedNotice }: ListProps) {
  const all = period.kind === 'all';
  const groups = groupRecords(records, period, now);
  const rows: ListRow[] = [
    ...groups.flatMap((group): ListRow[] => [...(group.title ? [{ type: 'group' as const, group }] : []), ...group.runs.map(run => ({ type: 'run' as const, run }))]),
    ...damaged.map(id => ({ type: 'damaged' as const, id })),
    ...(!records.length && !damaged.length ? [{ type: 'empty' as const }] : []),
    ...(all && groups.length ? [{ type: 'end' as const }] : []),
  ];
  const renderRow = ({ item: row }: { item: ListRow }) => {
    switch (row.type) {
      case 'group': return <View style={ui.groupHead} accessible accessibilityRole="header" accessibilityLabel={`${row.group.title}, ${groupTotal(row.group)}`}>
        <Text style={ui.groupTitle}>{row.group.title}</Text><Text style={ui.groupTotal}>{groupTotal(row.group)}</Text>
      </View>;
      case 'run': return <RecordRow run={row.run} busy={busy} onOpen={onOpen} onRecover={onRecover} />;
      case 'damaged': return <View style={{ paddingVertical: 8 }}>{damagedNotice(row.id)}</View>;
      case 'empty': return <Text style={ui.empty}>첫 러닝을 마치면 여기에 남아요.</Text>;
      case 'end': return <Text style={ui.end}>여기가 첫 기록이에요</Text>;
    }
  };
  // 기간을 바꾸면 맨 위에서 다시 시작한다
  return <FlatList key={periodLabel(period)} data={rows} keyExtractor={rowKey} renderItem={renderRow} style={{ flex: 1 }}
    contentContainerStyle={ui.list} showsVerticalScrollIndicator={false} initialNumToRender={12} windowSize={9}
    ListHeaderComponent={<View style={ui.listHead}>
      <View style={ui.periodRow}>
        {records.length ? <Pressable accessibilityRole="button" accessibilityLabel={`기간 고르기, 지금 ${periodLabel(period)}`} onPress={onPeriod} style={ui.periodButton}>
          <Text numberOfLines={1} style={ui.periodText}>{periodLabel(period)}</Text><SymbolView name="chevron.down" size={16} weight="semibold" tintColor={Colors.textMuted} />
        </Pressable> : <Text accessibilityRole="header" style={ui.periodText}>{periodLabel(period)}</Text>}
        {!all ? <Pressable accessibilityRole="button" onPress={onClearPeriod} style={({ pressed }) => [ui.chip, pressed && { opacity: 0.7 }]}><Text style={ui.chipText}>전체 보기</Text></Pressable> : null}
      </View>
      <RecordSummary records={records} period={period} />
    </View>} />;
}, sameList);

/** 기간 시트. 열 때마다 새로 그려서 지금 고른 기간의 연도에서 시작한다. 흰색으로 채운 것은 지금 보는 기간 하나뿐이다. */
export function RecordPeriodSheet({ visible, records, period, onSelect, onClose }: { visible: boolean; records: RunSummary[]; period: RecordPeriod; onSelect: (period: RecordPeriod) => void; onClose: () => void }) {
  const options = periodOptions(records);
  const [tab, setTab] = useState<'month' | 'year'>(period.kind === 'year' ? 'year' : 'month');
  const [year, setYear] = useState(period.kind === 'all' ? options[0]?.year ?? new Date().getFullYear() : period.year);
  const index = options.findIndex(option => option.year === year);
  const months = options[index]?.months ?? Array<number>(12).fill(0);
  // 이미 보고 있는 기간을 누르면 아무 일도 없고 시트도 닫히지 않는다
  const choose = (next: RecordPeriod) => { if (!samePeriod(next, period)) onSelect(next); };
  const all = period.kind === 'all';
  return <RunSheet visible={visible} title="기간" onClose={onClose}>
    <View style={{ flexDirection: 'row' }}>
      <Pressable accessibilityRole="button" accessibilityLabel="전체 기록" accessibilityState={{ selected: all }} onPress={() => choose({ kind: 'all' })} style={[ui.chip, all && ui.chosen]}>
        <Text style={[ui.chipText, all && ui.chosenText]}>전체</Text>
      </Pressable>
    </View>
    <View accessibilityRole="tablist" style={[ui.tabs, { backgroundColor: Colors.bg }]}>
      {(['month', 'year'] as const).map(key => <Pressable key={key} accessibilityRole="tab" accessibilityState={{ selected: tab === key }} onPress={() => setTab(key)} style={[ui.tab, tab === key && ui.tabActive]}>
        <Text style={[ui.tabText, tab === key && ui.tabTextActive]}>{key === 'month' ? '월' : '연도'}</Text>
      </Pressable>)}
    </View>
    {/* 월과 연도를 바꿔도 시트 높이가 같다 */}
    <View style={ui.sheetPane}>{tab === 'month' ? <>
      <View style={ui.yearStepper}>
        <Pressable accessibilityRole="button" accessibilityLabel="이전 연도" disabled={index < 0 || index >= options.length - 1} onPress={() => setYear(options[index + 1].year)} style={ui.stepper}><SymbolView name="chevron.left" size={18} tintColor={index >= 0 && index < options.length - 1 ? Colors.text : Colors.borderStrong} /></Pressable>
        <Text style={ui.yearLabel}>{year}년</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="다음 연도" disabled={index <= 0} onPress={() => setYear(options[index - 1].year)} style={ui.stepper}><SymbolView name="chevron.right" size={18} tintColor={index > 0 ? Colors.text : Colors.borderStrong} /></Pressable>
      </View>
      <View style={ui.monthGrid}>
        {months.map((count, m) => {
          const selected = samePeriod({ kind: 'month', year, month: m + 1 }, period);
          return <Pressable key={m} accessibilityRole="button" accessibilityLabel={`${year}년 ${m + 1}월${count ? `, ${count}번` : ', 기록 없음'}`} accessibilityState={{ disabled: !count, selected }} disabled={!count} onPress={() => choose({ kind: 'month', year, month: m + 1 })} style={[ui.month, !count && { backgroundColor: 'transparent' }, selected && ui.chosen]}>
            <Text style={[ui.monthText, !count && { color: Colors.weekend }, selected && ui.chosenText]}>{m + 1}월</Text>
            {count ? <Text style={[ui.monthCount, selected && ui.chosenText]}>{count}번</Text> : null}
          </Pressable>;
        })}
      </View>
    </> : options.map(option => {
      const selected = samePeriod({ kind: 'year', year: option.year }, period);
      return <Pressable key={option.year} accessibilityRole="button" accessibilityLabel={`${option.year}년, ${groupTotal(option)}`} accessibilityState={{ selected }} onPress={() => choose({ kind: 'year', year: option.year })} style={[ui.year, selected && ui.chosen]}>
        <Text style={[ui.yearText, selected && ui.chosenText]}>{option.year}년</Text><Text style={[ui.groupTotal, selected && ui.chosenText]}>{groupTotal(option)}</Text>
      </Pressable>;
    })}</View>
  </RunSheet>;
}

const ui = StyleSheet.create({
  tabs: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: 16, backgroundColor: Colors.bgCard },
  tab: { flex: 1, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  tabActive: { backgroundColor: '#3A444F' },
  tabText: { color: Colors.textMuted, fontFamily: Fonts.sans, fontSize: FontSize.body },
  tabTextActive: { color: Colors.text, fontFamily: Fonts.sansBold },
  connections: { flexDirection: 'row', borderRadius: 20, backgroundColor: Colors.bgCard },
  connection: { flex: 1, minHeight: 76, paddingVertical: 12, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', gap: 4 },
  connectionDivider: { borderLeftWidth: 1, borderLeftColor: Colors.border },
  connectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  connectionTitle: { color: Colors.text, fontFamily: Fonts.sansBold, fontSize: FontSize.body },
  connectionStatus: { fontFamily: Fonts.sans, fontSize: FontSize.note },
  list: { paddingHorizontal: 16, paddingBottom: 24 },
  listHead: { gap: 10, paddingTop: 6 },
  periodRow: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  periodButton: { flexShrink: 1, height: 44, flexDirection: 'row', alignItems: 'center', gap: 6 },
  periodText: { flexShrink: 1, color: Colors.text, fontFamily: Fonts.sansBold, fontSize: FontSize.group },
  chip: { height: 40, borderRadius: 20, paddingHorizontal: 18, justifyContent: 'center', backgroundColor: Colors.bgRaised },
  chipText: { color: Colors.text, fontFamily: Fonts.sansBold, fontSize: FontSize.body },
  chosen: { backgroundColor: Colors.text },
  chosenText: { color: Colors.accentText },
  summary: { paddingHorizontal: 16, paddingVertical: 14, gap: 8, borderRadius: 20, backgroundColor: Colors.bgCard },
  summaryHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  summaryTitle: { color: Colors.text, fontFamily: Fonts.sansBold, fontSize: FontSize.body },
  summaryCaption: { color: Colors.textMuted, fontFamily: Fonts.sans, fontSize: FontSize.note, flexShrink: 1, textAlign: 'right' },
  summaryBody: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 },
  summaryKm: { flexShrink: 1, color: Colors.text, fontFamily: Fonts.sansBold, fontSize: 36, fontVariant: ['tabular-nums'] },
  summaryUnit: { color: Colors.textMuted, fontFamily: Fonts.sans, fontSize: FontSize.body },
  summaryStats: { alignItems: 'flex-end', gap: 6 },
  summaryStat: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  summaryValue: { color: Colors.text, fontFamily: Fonts.sansBold, fontSize: FontSize.name, fontVariant: ['tabular-nums'] },
  change: { color: Colors.textMuted, fontFamily: Fonts.sans, fontSize: FontSize.note },
  groupHead: { flexDirection: 'row', alignItems: 'baseline', gap: 10, paddingTop: 20, paddingBottom: 2 },
  groupTitle: { color: Colors.text, fontFamily: Fonts.sansBold, fontSize: FontSize.name },
  groupTotal: { color: Colors.textMuted, fontFamily: Fonts.sans, fontSize: FontSize.note, fontVariant: ['tabular-nums'] },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 80, borderBottomWidth: 1, borderBottomColor: Colors.border },
  thumb: { width: 50, height: 50, borderRadius: 14, backgroundColor: Colors.bgCard, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  rowBody: { flex: 1, minWidth: 0, gap: 5 },
  rowTop: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  km: { color: Colors.text, fontFamily: Fonts.sansBold, fontSize: 20, fontVariant: ['tabular-nums'] },
  kmUnit: { color: Colors.textMuted, fontFamily: Fonts.sans, fontSize: FontSize.note },
  date: { color: Colors.textMuted, fontFamily: Fonts.sans, fontSize: FontSize.note },
  stats: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  stat: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  statValue: { color: Colors.text, fontFamily: Fonts.sans, fontSize: FontSize.body, fontVariant: ['tabular-nums'] },
  recover: { minHeight: 44, justifyContent: 'center' },
  recoverText: { color: Colors.accentSoftText, fontFamily: Fonts.sansBold, fontSize: FontSize.note },
  empty: { color: Colors.textMuted, fontFamily: Fonts.sans, fontSize: FontSize.body, paddingVertical: 20 },
  end: { color: Colors.textMuted, fontFamily: Fonts.sans, fontSize: FontSize.note, textAlign: 'center', paddingVertical: 20 },
  sheetPane: { minHeight: 262, gap: 10 },
  yearStepper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stepper: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  yearLabel: { color: Colors.text, fontFamily: Fonts.sansBold, fontSize: FontSize.name },
  monthGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  month: { flexBasis: '22%', flexGrow: 1, height: 62, borderRadius: 14, backgroundColor: Colors.bg, alignItems: 'center', justifyContent: 'center', gap: 1 },
  monthText: { color: Colors.text, fontFamily: Fonts.sansBold, fontSize: FontSize.body },
  monthCount: { color: Colors.textMuted, fontFamily: Fonts.sans, fontSize: FontSize.note },
  year: { minHeight: 62, paddingHorizontal: 18, borderRadius: 14, backgroundColor: Colors.bg, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  yearText: { color: Colors.text, fontFamily: Fonts.sansBold, fontSize: FontSize.name },
});
