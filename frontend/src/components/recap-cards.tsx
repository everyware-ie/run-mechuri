import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Bars, BigNumber, cardText, Chip, Circles, DISPLAY, LABEL, RunnerArt, Stat, StatRow, YearCalendar } from '@/components/recap-card-parts';
import { RecapNext } from '@/components/recap-next';
import { RecapRouteMark } from '@/components/recap-route-mark';
import { RecapShare } from '@/components/recap-share';
import type { RecapScene } from '@/components/recap-story';
import { BottomSheet } from '@/components/sheet';
import { Colors, Fonts } from '@/constants/theme';
import { RECAP_YEAR, type Recap } from '@/lib/recap';
import { formatDuration, formatKm, formatPace, metaphorLine, monthDay, routeHeadline, runnerChips, runnerTitle, shareText, streakLine, WEEKDAYS, type CardKey, type RecapPick } from '@/lib/recap-format';
import { recordRecapEvent } from '@/lib/recap-sync';
import type { Point } from '@/lib/route-projection';

import type { RecapRun } from '../../modules/health-kit-bridge/src/HealthKitBridge.types';
import HealthKitBridge from '../../modules/health-kit-bridge/src/HealthKitBridgeModule';

// PRD: 2026 러닝 리캡 "카드 (1차)". 시안 C1~C7, E2(기록 1건), E3(경로 없음).
// 화면 오른쪽을 누르면 다음, 왼쪽(30%)은 이전. 버튼·막대 위는 그 조각이 먼저 받아 넘기지 않는다. 자동 넘김 없음(2026-12-27).

type Pick = RecapPick;
/** undefined: 아직 읽는 중, null: 예시라 장식 그림, []: 경로 없음 */
type Route = { id: string; points: Point[] | null } | undefined;

const PICK_LABEL: Record<Pick, string> = { longest: '2026년 가장 멀리', first: '2026년 첫 러닝', custom: '직접 고른 날' };
const UNIT_LABEL = { full: 'FULL MARATHON = 42.195 KM', half: 'HALF MARATHON = 21.0975 KM', '5k': '5 KM' } as const;

type Props = {
  recap: Recap;
  /** 최신순 */
  runs: RecapRun[];
  sample: boolean;
  /** 리캡을 시작한 계정의 토큰. 공유 창을 연 기록을 이 계정에만 남긴다 */
  token: string | null;
  onClose: () => void;
};

export function RecapCards({ recap, runs, sample, token, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const contentWidth = width - 48;

  const cards = useMemo(() => (['total', recap.topMonth && 'month', recap.when && 'when', 'metaphor', 'route', 'type', 'summary'] as const)
    .filter((c): c is CardKey => !!c), [recap]);
  const [index, setIndex] = useState(0);
  const card = cards[index];

  // 카드 1 월별 막대
  const [month, setMonth] = useState<number | null>(null);

  // 카드 5 남길 날(FRD §7). 기본은 가장 멀리 달린 날, 1건이면 첫 러닝
  const single = runs.length === 1;
  const [pick, setPick] = useState<{ kind: Pick; id: string }>(() => recap.featured.longestId
    ? { kind: 'longest', id: recap.featured.longestId } : { kind: 'first', id: recap.featured.firstId });
  const [sheet, setSheet] = useState<null | 'pick' | 'list'>(null);
  const [draft, setDraft] = useState(pick);
  const [showRoute, setShowRoute] = useState(true);
  const chosen = runs.find(r => r.id === pick.id);

  // 고른 기록의 경로. 다른 기록의 것이 남아 있으면 아직 읽는 중이다. 예시는 장식 그림을 쓴다.
  // 읽다 실패한 것(failed)은 경로 없음과 나눠 다시 시도를 둔다
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ id: string; attempt: number; points: Point[] | 'failed' } | null>(null);
  useEffect(() => {
    if (sample) return;
    let alive = true;
    HealthKitBridge.getRoute(pick.id)
      .then(track => { if (alive) setLoaded({ id: pick.id, attempt, points: track.coordinates }); })
      .catch(() => { if (alive) setLoaded({ id: pick.id, attempt, points: 'failed' }); });
    return () => { alive = false; };
  }, [pick.id, sample, attempt]);
  const current = loaded?.id === pick.id && loaded.attempt === attempt ? loaded : null;
  const routeFailed = current?.points === 'failed';
  const route: Route = sample ? { id: pick.id, points: null }
    : current && current.points !== 'failed' ? { id: current.id, points: current.points } : undefined;
  const loadingRoute = route === undefined;
  const retryRoute = () => setAttempt(a => a + 1);
  const noRoute = !!route && route.points !== null && route.points.length < 2;

  // 카드마다 공유(PRD). 마지막 카드는 '한 장으로 공유'
  const [sharing, setSharing] = useState(false);
  const scene: RecapScene = { recap, sample, chosen, pick: pick.kind, single, points: route?.points, noRoute, showRoute };
  const onShare = () => {
    setSharing(true);
    if (!sample && token) void recordRecapEvent(token, 'SHARE_OPENED', card);
  };

  // 카드 7 다음(N1): 고른 날의 경로가 있으면 경로 꾸미기 안내, 없으면(E3) 기록 선택으로 보낸다.
  // 예시 리캡은 꾸밀 실제 기록이 없어 리캡을 닫는다
  const [ended, setEnded] = useState(false);
  const end = () => {
    if (sample) onClose();
    else if (routeFailed) retryRoute();
    else if (loadingRoute) return;
    else if (!chosen || noRoute) router.push('/record-selection');
    else setEnded(true);
  };
  const next = () => { if (index < cards.length - 1) { setIndex(index + 1); setMonth(null); } else end(); };
  const prev = () => { if (index > 0) { setIndex(index - 1); setMonth(null); } };

  const routeArt = (w: number, h: number) => routeFailed ? (
    <Pressable onPress={retryRoute} accessibilityRole="button" style={[styles.routeRetry, { width: w, height: h }]}>
      <Text style={cardText.sub}>경로를 읽지 못했어요</Text>
      <Text style={styles.routeRetryText}>다시 시도</Text>
    </Pressable>
  ) : loadingRoute ? <View style={{ width: w, height: h }} />
    : noRoute ? <YearCalendar runDays={recap.runDays} />
    : <RecapRouteMark size={w} height={h} points={route?.points ?? undefined} />;

  const totalKm = formatKm(recap.totals.distanceMeters);

  const body = (() => {
    switch (card) {
      case 'total': {
        const t = recap.totals;
        const sel = month === null ? null : recap.monthly[month];
        return (
          <>
            <Text style={cardText.title}>{t.days}일 동안 {totalKm} km를 달렸어요.</Text>
            <View style={{ marginTop: 20 }}><BigNumber value={totalKm} unit="km" /></View>
            <View style={[styles.row, { marginTop: 22 }]}>
              <Stat label="RUNS" value={`${t.runs}회`} />
              <Stat label="TIME" value={formatDuration(t.durationSeconds)} />
              <Stat label="AVG PACE" value={t.paceSecPerKm === null ? '—' : formatPace(t.paceSecPerKm)} />
            </View>
            {/* FRD §2: 거리가 빠진 기록은 합계에서만 빼고 집계한 건수를 표시한다 */}
            {t.runsWithDistance < t.runs && <Text style={[styles.mono, { marginTop: 10 }]}>거리는 {t.runsWithDistance}회 기준</Text>}
            <View style={[cardText.box, { marginTop: 20 }]}>
              <View style={styles.dot} />
              <Text style={cardText.boxText}>{streakLine(recap.streak)}</Text>
            </View>
            <View style={[styles.between, { marginTop: 24 }]}>
              <Text style={styles.mono}>MONTHLY · KM</Text>
              <Text style={styles.mono}>막대를 눌러 보기</Text>
            </View>
            <View style={{ marginTop: 12 }}>
              <Bars values={recap.monthly.map(m => m.distanceMeters)} labels={recap.monthly.map((_, i) => String(i + 1))}
                width={contentWidth} height={140} barWidth={22} highlight={month} onPressBar={i => setMonth(i === month ? null : i)} />
              {sel && month !== null && (
                <View style={styles.tooltip} pointerEvents="none">
                  <Text style={styles.tooltipTitle}>{month + 1}월</Text>
                  <Text style={styles.tooltipText}>{formatKm(sel.distanceMeters)} km · {sel.runs}회 · {formatDuration(sel.durationSeconds)}</Text>
                </View>
              )}
            </View>
          </>
        );
      }
      case 'month': {
        const top = recap.topMonth!;
        return (
          <>
            <Text style={cardText.title}>{top.month}월에 가장 멀리 달렸어요. {formatKm(top.distanceMeters)} km.</Text>
            <View style={styles.centerFill}>
              <Text style={[styles.hugeNumber, { fontSize: 140, lineHeight: 140, letterSpacing: -6 }, cardText.glow]}>
                {top.month}<Text style={styles.hugeUnit}>월</Text>
              </Text>
              <View style={{ marginTop: 28 }}>
                <Bars values={recap.monthly.map(m => m.distanceMeters)} labels={recap.monthly.map((_, i) => String(i + 1))}
                  width={contentWidth} height={120} barWidth={22} highlight={top.month - 1} />
              </View>
            </View>
            {top.frequent && (
              <View style={[cardText.box, styles.between]}>
                <Text style={cardText.boxText}>가장 자주 뛴 달은 {top.frequent.month}월, {top.frequent.days}일</Text>
                <Text style={styles.mono}>DAYS</Text>
              </View>
            )}
          </>
        );
      }
      case 'when': {
        const w = recap.when!;
        return (
          <>
            <Text style={cardText.title}>{WEEKDAYS[w.weekday]}요일에 가장 많이 뛰었어요.</Text>
            <View style={{ marginTop: 22 }}>
              <Bars values={w.weekdayCounts} labels={WEEKDAYS} width={contentWidth} height={150} barWidth={22} labelSize={12} highlight={w.weekday} />
            </View>
            <View style={{ flex: 1 }} />
            <Text style={[cardText.title, { fontSize: 22, lineHeight: 30 }]}>주로 {w.period} {w.hour}시에 출발했어요.</Text>
            <View style={{ marginTop: 18 }}>
              <Bars values={w.hourCounts} labels={w.hourCounts.map((_, h) => (h % 3 === 0 ? String(h) : null))}
                width={contentWidth} height={110} barWidth={contentWidth / 33} highlight={w.hour} />
            </View>
            <View style={[styles.between, { marginTop: 4 }]}>
              <Text style={styles.mono}>0시</Text>
              <Text style={styles.mono}>23시</Text>
            </View>
          </>
        );
      }
      case 'metaphor': {
        const line = metaphorLine(recap.totals.distanceMeters, recap.distanceMetaphor);
        return (
          <>
            <Text lineBreakStrategyIOS="hangul-word" style={cardText.title}>{line.text}</Text>
            <View style={styles.centerFill}>
              {/* 글자 그림자(빛번짐)가 글자 칸에서 잘리지 않게 칸 둘레에 여백을 두고, 같은 만큼 바깥 여백을 빼서 자리는 그대로 둔다 */}
              <Text style={[styles.hugeNumber, { fontSize: 120, lineHeight: 120, letterSpacing: -5, padding: 32, margin: -32 }, cardText.glow]}>{line.big}</Text>
              <View style={{ marginTop: 22 }}><Circles ratio={recap.distanceMetaphor.ratio} /></View>
              <Text style={[styles.mono, { marginTop: 14 }]}>{UNIT_LABEL[recap.distanceMetaphor.unit]}</Text>
            </View>
          </>
        );
      }
      case 'route': {
        const toggle = !noRoute && (
          <View style={styles.toggle}>
            <Text style={styles.toggleText}>경로 그림</Text>
            <Switch value={showRoute} onValueChange={setShowRoute} trackColor={{ true: Colors.accent }} accessibilityLabel="경로 그림" />
          </View>
        );
        const dayKm = chosen?.distanceMeters ? formatKm(chosen.distanceMeters) : '—';
        const hidden = (
          <View style={[styles.centerFill, { alignItems: 'flex-start' }]}>
            <BigNumber value={dayKm} unit="km" size={96} />
            <Text style={[cardText.sub, { marginTop: 10 }]}>경로 그림 없이 숫자만 보여 줘요</Text>
          </View>
        );
        if (single && chosen) {
          // E2: 기록이 1건이면 '올해의 첫 러닝' 한 장(FRD §7). 경로 숨기기는 여기에도 둔다(PRD)
          return (
            <>
              <Text style={cardText.title}>2026년의 첫 러닝</Text>
              {showRoute || noRoute ? <View style={styles.centerFill}>{routeArt(260, 250)}</View> : hidden}
              <StatRow>
                <Stat label="날짜" value={monthDay(chosen.date)} size={24} />
                <Stat label="거리" value={chosen.distanceMeters ? `${formatKm(chosen.distanceMeters)} km` : '—'} size={24} />
              </StatRow>
            </>
          );
        }
        const chipRow = (
          <View style={[styles.row, { marginTop: 12, alignItems: 'center' }]}>
            <Pressable onPress={() => { setDraft(pick); setSheet('pick'); }} accessibilityRole="button" style={styles.changeChip}>
              <Text style={styles.changeChipText}>{PICK_LABEL[pick.kind]} · 바꾸기</Text>
              <SymbolView name="chevron.right" size={12} tintColor={Colors.textMuted} />
            </Pressable>
            <View style={{ flex: 1 }} />
            {toggle}
          </View>
        );
        if (noRoute) {
          // E3: 경로가 없으면 그 자리에 뛴 날 달력. GPS 접근을 묻지 않는다(PRD)
          return (
            <>
              <Text style={cardText.title}>2026년에 {recap.totals.days}일을 달렸어요.</Text>
              <View style={styles.centerFill}>{routeArt(contentWidth, 270)}</View>
              <StatRow>
                <Stat label="2026년 달린 거리" value={`${totalKm} km`} size={24} />
                <Stat label="실내 러닝" value={`${recap.totals.indoorRuns}회`} size={24} />
              </StatRow>
              {runs.length > 1 && chipRow}
            </>
          );
        }
        const headline = routeHeadline(pick.kind, dayKm);
        return (
          <>
            <Text style={cardText.title}>{chosen ? monthDay(chosen.date) : ''},{'\n'}{headline}</Text>
            {showRoute ? <View style={styles.centerFill}>{routeArt(280, 270)}</View> : hidden}
            <StatRow>
              <Stat label="2026년 달린 거리" value={`${totalKm} km`} size={22} />
              <Stat label="이날 달린 거리" value={`${dayKm} km`} size={22} />
            </StatRow>
            {chipRow}
          </>
        );
      }
      case 'type': {
        const t = recap.runnerType;
        return (
          <>
            <Text style={styles.mono}>나는 어떤 러너</Text>
            <View style={[styles.centerFill, { alignItems: 'flex-start', gap: 26 }]}>
              <View style={styles.badge}>
                <RunnerArt period={t.period} size={176} />
              </View>
              {/* 가장 긴 수식어('나만의 속도로 달리는')도 두 줄 안에 들도록 글자를 줄인다 */}
              <Text style={[styles.typeTitle, cardText.glow]} numberOfLines={2} adjustsFontSizeToFit>
                {t.modifier}{'\n'}{[t.period, '러너'].filter(Boolean).join(' ')}
              </Text>
              <View style={[styles.row, { flexWrap: 'wrap', gap: 8 }]}>
                {runnerChips(recap).map(c => <Chip key={c}>{c}</Chip>)}
              </View>
            </View>
          </>
        );
      }
      case 'summary':
        return (
          <>
            <Text style={styles.mono}>나의 {RECAP_YEAR}</Text>
            <Text style={[cardText.title, { marginTop: 14, fontSize: 32, lineHeight: 38, letterSpacing: -0.8 }]}>{runnerTitle(recap.runnerType)}</Text>
            {/* 카드 5에서 경로 그림을 숨겼으면 여기서도 숨긴다 */}
            <View style={styles.centerFill}>{(showRoute || noRoute) && routeArt(250, 240)}</View>
            <StatRow>
              <Stat label="2026년 달린 거리" value={`${totalKm} km`} size={26} />
              <Stat label="뛴 날" value={`${recap.totals.days}일`} size={26} />
            </StatRow>
          </>
        );
    }
  })();

  const pickOptions: { kind: Pick; id: string }[] = [];
  if (recap.featured.longestId) pickOptions.push({ kind: 'longest', id: recap.featured.longestId });
  if (recap.featured.firstId !== recap.featured.longestId) pickOptions.push({ kind: 'first', id: recap.featured.firstId });
  const runLabel = (id: string) => {
    const r = runs.find(x => x.id === id);
    return r ? [monthDay(r.date), r.distanceMeters ? `${formatKm(r.distanceMeters)} km` : null, r.isIndoor ? '실내' : null].filter(Boolean).join(' · ') : '';
  };

  if (ended && chosen && route?.points) return <RecapNext run={chosen} points={route.points} onClose={onClose} />;

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.progress} accessibilityLabel={`카드 ${index + 1}/${cards.length}`}>
        {cards.map((c, i) => <View key={c} style={[styles.progressCell, i <= index && styles.progressOn]} />)}
      </View>
      <View style={styles.top}>
        <View style={[styles.row, { alignItems: 'center', gap: 8 }]}>
          <Text style={styles.mono}>{RECAP_YEAR} RECAP · {index + 1}/{cards.length}</Text>
          {sample && <Text style={styles.sampleTag}>예시</Text>}
        </View>
        <Pressable onPress={onClose} hitSlop={8} accessibilityRole="button" accessibilityLabel="닫기" style={styles.iconBtn}>
          <SymbolView name="xmark" size={18} tintColor={Colors.text} />
        </Pressable>
      </View>

      <Pressable style={styles.body} accessibilityRole="button" accessibilityHint="오른쪽을 누르면 다음 카드, 왼쪽을 누르면 이전 카드"
        onPress={e => (e.nativeEvent.pageX < width * 0.3 ? prev() : next())}>
        {body}
      </Pressable>

      <View style={[styles.foot, { paddingBottom: insets.bottom + 18 }]}>
        {card === 'summary' ? (
          <Pressable onPress={onShare} accessibilityRole="button" style={styles.primary}>
            <Text style={styles.primaryText}>한 장으로 공유</Text>
          </Pressable>
        ) : (
          <>
            <Pressable onPress={onShare} accessibilityRole="button" style={styles.share}>
              <SymbolView name="square.and.arrow.up" size={16} tintColor={Colors.text} />
              <Text style={styles.shareText}>이 카드 공유</Text>
            </Pressable>
            {/* 버튼처럼 보이지 않는 안내 글. 눌러도 카드 오른쪽을 누른 것과 같이 다음으로 넘어간다 */}
            <Pressable onPress={next} accessibilityLabel="다음 카드" style={styles.tapArea}>
              <Text style={styles.tap}>눌러서 다음</Text>
            </Pressable>
          </>
        )}
      </View>

      <BottomSheet visible={sheet === 'pick'} onClose={() => setSheet(null)}>
        <Text style={styles.sheetTitle}>어떤 날을 남길까요?</Text>
        <View style={styles.optionCard}>
          {pickOptions.map(o => (
            <Pressable key={o.kind} onPress={() => setDraft(o)} accessibilityRole="radio" accessibilityState={{ selected: draft.kind === o.kind }} style={styles.option}>
              <View style={[styles.radio, draft.kind === o.kind && styles.radioOn]} />
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={styles.optionTitle}>{o.kind === 'longest' ? '2026년 가장 멀리 달린 날' : '2026년 첫 러닝'}</Text>
                <Text style={styles.optionHint}>{runLabel(o.id)}</Text>
              </View>
            </Pressable>
          ))}
          <Pressable onPress={() => setSheet('list')} accessibilityRole="button" style={[styles.option, { borderBottomWidth: 0 }]}>
            <View style={[styles.radio, draft.kind === 'custom' && styles.radioOn]} />
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={styles.optionTitle}>직접 고르기</Text>
              {draft.kind === 'custom' && <Text style={styles.optionHint}>{runLabel(draft.id)}</Text>}
            </View>
            <SymbolView name="chevron.right" size={14} tintColor={Colors.textMuted} />
          </Pressable>
        </View>
        <Pressable onPress={() => { setPick(draft); setSheet(null); }} accessibilityRole="button" style={[styles.primary, { flex: 0, marginTop: 22 }]}>
          <Text style={styles.primaryText}>이 날로 남기기</Text>
        </Pressable>
      </BottomSheet>

      {sharing && (
        <RecapShare scene={scene} card={card} index={index} total={cards.length} text={shareText(recap, runs)} onClose={() => setSharing(false)} />
      )}

      {/* 직접 고르기: 실내 기록까지 모두 보인다(PRD: 편집용 기록 선택 필터를 쓰면 실내 러너가 빠진다) */}
      <BottomSheet visible={sheet === 'list'} onClose={() => setSheet('pick')}>
        <Text style={styles.sheetTitle}>직접 고르기</Text>
        <ScrollView style={{ maxHeight: 420 }}>
          {runs.map(r => (
            <Pressable key={r.id} onPress={() => { setDraft({ kind: 'custom', id: r.id }); setSheet('pick'); }} accessibilityRole="button" style={styles.listRow}>
              <Text style={styles.optionTitle}>{runLabel(r.id)}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </BottomSheet>
    </View>
  );
}

// 시안 .prog, .ctop, .cbody, .cfoot, .share, .tap, .sheet, .opt, .radio 값
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  progress: { flexDirection: 'row', gap: 4, paddingTop: 6, paddingHorizontal: 16 },
  progressCell: { flex: 1, height: 3, borderRadius: 2, backgroundColor: 'rgba(237,241,245,0.18)' },
  progressOn: { backgroundColor: Colors.text },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 4, paddingLeft: 20, paddingRight: 8 },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, paddingTop: 18, paddingHorizontal: 24 },
  foot: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 16, paddingHorizontal: 24 },
  row: { flexDirection: 'row', gap: 10 },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  centerFill: { flex: 1, justifyContent: 'center', alignItems: 'center', minHeight: 0 },
  mono: { fontFamily: LABEL, fontSize: 11, lineHeight: 15, letterSpacing: 1.3, color: Colors.textMuted },
  sampleTag: { fontFamily: Fonts.sansBold, fontSize: 11, color: Colors.text, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, borderWidth: 1, borderColor: Colors.borderStrong, overflow: 'hidden' },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: Colors.accent },
  tooltip: { position: 'absolute', right: 0, top: -8, borderRadius: 14, backgroundColor: '#1E242B', paddingVertical: 10, paddingHorizontal: 12, gap: 4, borderWidth: 1, borderColor: 'rgba(255,90,43,0.6)' },
  tooltipTitle: { fontFamily: Fonts.sansBold, fontSize: 13, color: Colors.text },
  tooltipText: { fontFamily: Fonts.sansBold, fontSize: 13, color: Colors.text },
  hugeNumber: { fontFamily: DISPLAY, color: Colors.text, alignSelf: 'flex-start' },
  hugeUnit: { fontFamily: Fonts.sansBold, fontSize: 40, letterSpacing: 0, color: Colors.text },
  changeChip: { height: 36, paddingHorizontal: 14, borderRadius: 18, backgroundColor: 'rgba(237,241,245,0.08)', flexDirection: 'row', alignItems: 'center', gap: 6 },
  changeChipText: { fontFamily: Fonts.sansBold, fontSize: 14, color: Colors.text },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  routeRetry: { alignItems: 'center', justifyContent: 'center', gap: 8 },
  routeRetryText: { fontFamily: Fonts.sansBold, fontSize: 15, color: Colors.text, minHeight: 44, textAlignVertical: 'center' },
  toggleText: { fontFamily: Fonts.sansBold, fontSize: 14, color: Colors.text },
  badge: {
    width: 180, height: 180, borderRadius: 90, borderWidth: 2, borderColor: Colors.accent,
    shadowColor: Colors.accent, shadowOpacity: 0.45, shadowRadius: 20, shadowOffset: { width: 0, height: 0 }, backgroundColor: Colors.bg,
  },
  typeTitle: { fontFamily: Fonts.sansBold, fontSize: 48, lineHeight: 54, letterSpacing: -1.4, color: Colors.text, alignSelf: 'stretch' },
  share: { flex: 1, height: 52, borderRadius: 26, borderWidth: 1, borderColor: 'rgba(237,241,245,0.28)', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  shareText: { fontFamily: Fonts.sansBold, fontSize: 16, color: Colors.text },
  tap: { fontFamily: Fonts.sans, fontSize: 12, color: Colors.textMuted },
  // 글자보다 조금 넓게 눌리게 하되, 공유 버튼의 폭은 그대로 둔다
  tapArea: { height: 52, paddingLeft: 12, justifyContent: 'center' },
  primary: { flex: 1, height: 56, borderRadius: 28, backgroundColor: Colors.accent, alignItems: 'center', justifyContent: 'center' },
  primaryText: { fontFamily: Fonts.sansBold, fontSize: 17, color: Colors.accentText },
  sheetTitle: { fontFamily: Fonts.sansBold, fontSize: 20, color: Colors.text, marginBottom: 22 },
  optionCard: { borderRadius: 22, backgroundColor: Colors.bg, paddingHorizontal: 18 },
  option: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 14, borderBottomWidth: 1, borderBottomColor: 'rgba(237,241,245,0.07)' },
  optionTitle: { fontFamily: Fonts.sansBold, fontSize: 16, color: Colors.text },
  optionHint: { fontFamily: Fonts.sans, fontSize: 13, color: Colors.textMuted },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: 'rgba(237,241,245,0.35)' },
  radioOn: { borderWidth: 6, borderColor: Colors.accent },
  listRow: { minHeight: 52, justifyContent: 'center', borderBottomWidth: 1, borderBottomColor: 'rgba(237,241,245,0.07)' },
});
