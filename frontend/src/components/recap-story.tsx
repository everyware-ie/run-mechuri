import { forwardRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Defs, LinearGradient, Rect, Stop, Svg } from 'react-native-svg';

import { Bars, BRAND, Circles, DISPLAY, LABEL, RunnerArt, YearCalendar } from '@/components/recap-card-parts';
import { RecapRouteMark } from '@/components/recap-route-mark';
import { Colors, Fonts } from '@/constants/theme';
import { RECAP_YEAR, type Recap } from '@/lib/recap';
import {
  formatClock, formatKm, formatPace, metaphorLine, monthDay, routeHeadline, runnerChips, runnerTitle, streakLine, WEEKDAYS,
  type CardKey, type RecapPick,
} from '@/lib/recap-format';
import type { Point } from '@/lib/route-projection';

import type { RecapRun } from '../../modules/health-kit-bridge/src/HealthKitBridge.types';

// 시안 S2 카드별 공유 이미지(스토리 9:16). 밖으로 나가는 그림이라 앱 화면과 따로 그린다.
// 모든 장에 카드 번호와 앱 이름(아래 가운데 'Runary')을 남겨 본 사람이 찾아올 수 있게 한다(PRD, 2026-12-28 지민).
// 시안은 너비 270 기준이다. width를 주면 모든 값을 그 비율로 키운다. 밖으로 나갈 때는 StoryFrame에 담는다.

/** 카드 화면과 공유 이미지가 함께 쓰는 지금 상태 */
export type RecapScene = {
  recap: Recap;
  sample: boolean;
  /** 카드 5에 남길 기록 */
  chosen: RecapRun | undefined;
  pick: RecapPick;
  /** 기록이 1건이면 카드 5가 '올해의 첫 러닝'(E2) */
  single: boolean;
  /** undefined: 읽는 중, null: 예시라 장식 그림 */
  points: Point[] | null | undefined;
  /** 경로가 없으면 달력(E3) */
  noRoute: boolean;
  showRoute: boolean;
};

type Props = { scene: RecapScene; card: CardKey; index: number; total: number; width: number };

export const StoryCard = forwardRef<View, Props>(function StoryCard({ scene, card, index, total, width }, ref) {
  const s = width / 270;
  const { recap } = scene;
  const km = formatKm(recap.totals.distanceMeters);
  const inner = 226 * s;
  const t = (size: number, extra?: object) => ({ fontSize: size * s, ...extra });

  const title = (text: string, words = false) => (
    <Text lineBreakStrategyIOS={words ? 'hangul-word' : undefined} style={[styles.title, t(16, { lineHeight: 23 * s, marginTop: 26 * s })]}>{text}</Text>
  );
  const stat = (label: string, value: string) => (
    <View style={{ flex: 1, gap: 6 * s }}>
      <Text style={[styles.statKey, t(8)]}>{label}</Text>
      <Text style={[styles.statValue, t(17)]}>{value}</Text>
    </View>
  );
  const stats = (children: React.ReactNode, line = true) => (
    <View style={[{ flexDirection: 'row', gap: 8 * s }, line && { borderTopWidth: 1, borderTopColor: 'rgba(237,241,245,0.12)', paddingTop: 10 * s }]}>{children}</View>
  );
  const art = (w: number, h: number) => scene.points === undefined ? null
    : scene.noRoute ? <YearCalendar runDays={recap.runDays} cell={4 * s} gap={2 * s} />
    : <RecapRouteMark size={w * s} height={h * s} glow={10} points={scene.points ?? undefined} />;
  const dayKm = scene.chosen?.distanceMeters ? formatKm(scene.chosen.distanceMeters) : '—';
  const hiddenKm = <Text style={[styles.big, t(64, { lineHeight: 64 * s, letterSpacing: -2.5 * s })]}>{dayKm}<Text style={[styles.unit, t(18)]}> km</Text></Text>;

  let body: React.ReactNode;
  let foot: React.ReactNode = null;
  switch (card) {
    case 'total':
      body = (
        <>
          {title(`${recap.totals.days}일 동안\n${km} km를 달렸어요.`)}
          <View style={styles.middle}>
            <Text style={[styles.big, t(60, { lineHeight: 60 * s, letterSpacing: -2.5 * s })]}>{km}<Text style={[styles.unit, t(18)]}> km</Text></Text>
            {/* FRD §2: 거리가 빠진 기록이 있으면 집계한 건수를 남긴다 */}
            {recap.totals.runsWithDistance < recap.totals.runs && <Text style={[styles.line, t(11, { marginTop: 8 * s })]}>거리는 {recap.totals.runsWithDistance}회 기준</Text>}
            <Text style={[styles.line, t(12, { marginTop: 14 * s })]}>{streakLine(recap.streak)}</Text>
            <View style={{ marginTop: 18 * s }}>
              <Bars values={recap.monthly.map(m => m.distanceMeters)} labels={recap.monthly.map(() => null)} width={inner} height={80 * s}
                barWidth={14 * s} highlight={recap.topMonth ? recap.topMonth.month - 1 : null} />
            </View>
          </View>
        </>
      );
      foot = stats(<>
        {stat('RUNS', `${recap.totals.runs}회`)}
        {stat('TIME', formatClock(recap.totals.durationSeconds))}
        {stat('/KM', recap.totals.paceSecPerKm === null ? '—' : formatPace(recap.totals.paceSecPerKm).replace('/km', ''))}
      </>, false);
      break;
    case 'month': {
      const top = recap.topMonth!;
      body = (
        <>
          {title(`${top.month}월에 가장 멀리 달렸어요.\n${formatKm(top.distanceMeters)} km.`)}
          <View style={styles.middle}>
            <Text style={[styles.big, styles.glow, t(72, { lineHeight: 72 * s, letterSpacing: -3 * s })]}>
              {top.month}<Text style={[styles.title, t(22)]}>월</Text>
            </Text>
            <View style={{ marginTop: 20 * s }}>
              <Bars values={recap.monthly.map(m => m.distanceMeters)} labels={recap.monthly.map((_, i) => String(i + 1))} width={inner} height={90 * s}
                barWidth={14 * s} labelSize={7 * s} highlight={top.month - 1} />
            </View>
          </View>
        </>
      );
      if (top.frequent) foot = <Text style={[styles.line, t(12)]}>가장 자주 뛴 달은 {top.frequent.month}월, {top.frequent.days}일</Text>;
      break;
    }
    case 'when': {
      const w = recap.when!;
      body = (
        <>
          {title(`${WEEKDAYS[w.weekday]}요일에 가장 많이 뛰었어요.`)}
          <View style={styles.middle}>
            <Bars values={w.weekdayCounts} labels={WEEKDAYS} width={inner} height={90 * s} barWidth={16 * s} labelSize={8 * s} highlight={w.weekday} />
            <Text style={[styles.line, t(13, { marginTop: 22 * s })]}>주로 {w.period} {w.hour}시에 출발했어요.</Text>
            <View style={{ marginTop: 10 * s }}>
              <Bars values={w.hourCounts} labels={w.hourCounts.map(() => null)} width={inner} height={64 * s} barWidth={7 * s} highlight={w.hour} />
            </View>
          </View>
        </>
      );
      break;
    }
    case 'metaphor': {
      const line = metaphorLine(recap.totals.distanceMeters, recap.distanceMetaphor);
      body = (
        <>
          {title(line.text.replace(', ', ',\n'), true)}
          <View style={styles.middle}>
            {/* 빛번짐이 글자 칸에서 잘리지 않게 둘레에 여백을 두고 같은 만큼 바깥 여백을 뺀다 */}
            <Text style={[styles.big, styles.glow, t(78, { lineHeight: 78 * s, letterSpacing: -3 * s, padding: 32 * s, margin: -32 * s })]}>{line.big}</Text>
            <View style={{ marginTop: 22 * s, maxWidth: inner }}><Circles ratio={recap.distanceMetaphor.ratio} size={22 * s} /></View>
          </View>
        </>
      );
      break;
    }
    case 'route':
      if (scene.single) {
        body = <>{title('2026년의 첫 러닝')}<View style={[styles.middle, styles.center]}>{scene.showRoute || scene.noRoute ? art(220, 212) : hiddenKm}</View></>;
        foot = stats(<>{stat('날짜', scene.chosen ? monthDay(scene.chosen.date) : '')}{stat('거리', `${dayKm} km`)}</>);
      } else if (scene.noRoute) {
        body = <>{title(`2026년에 ${recap.totals.days}일을 달렸어요.`)}<View style={[styles.middle, styles.center]}>{art(220, 212)}</View></>;
        foot = stats(<>{stat('2026년 달린 거리', `${km} km`)}{stat('실내 러닝', `${recap.totals.indoorRuns}회`)}</>);
      } else {
        body = (
          <>
            {title(`${scene.chosen ? monthDay(scene.chosen.date) : ''},\n${routeHeadline(scene.pick, dayKm)}`)}
            <View style={[styles.middle, styles.center]}>
              {scene.showRoute ? art(220, 212) : hiddenKm}
            </View>
          </>
        );
        foot = stats(<>{stat('2026년 달린 거리', `${km} km`)}{stat('이날 달린 거리', `${dayKm} km`)}</>);
      }
      break;
    case 'type': {
      const r = recap.runnerType;
      body = (
        <>
          {title('나는 어떤 러너')}
          <View style={styles.middle}>
            {/* FRD §6: 카드 6과 같은 그림 */}
            <View style={[styles.badge, { width: 96 * s, height: 96 * s, borderRadius: 48 * s, marginBottom: 18 * s }]}>
              <RunnerArt period={r.period} size={94 * s} />
            </View>
            <Text style={[styles.title, styles.glow, t(38, { lineHeight: 44 * s, letterSpacing: -1 * s })]} numberOfLines={2} adjustsFontSizeToFit>
              {r.modifier}{'\n'}{[r.period, '러너'].filter(Boolean).join(' ')}
            </Text>
            <View style={{ marginTop: 20 * s, flexDirection: 'row', flexWrap: 'wrap', gap: 6 * s }}>
              {runnerChips(recap).map(c => (
                <View key={c} style={[styles.chip, { height: 28 * s, paddingHorizontal: 12 * s, borderRadius: 14 * s }]}>
                  <Text style={[styles.chipText, t(12)]}>{c}</Text>
                </View>
              ))}
            </View>
          </View>
        </>
      );
      break;
    }
    case 'summary':
      body = (
        <>
          {title(`나의 ${RECAP_YEAR}`)}
          <View style={styles.middle}>
            <Text style={[styles.title, t(26, { lineHeight: 31 * s, letterSpacing: -0.6 * s })]}>{runnerTitle(recap.runnerType)}</Text>
            <View style={[styles.center, { marginTop: 8 * s }]}>{(scene.showRoute || scene.noRoute) && art(170, 164)}</View>
          </View>
        </>
      );
      foot = stats(<>{stat('2026년 달린 거리', `${km} km`)}{stat('뛴 날', `${recap.totals.days}일`)}</>);
      break;
  }

  return (
    <View ref={ref} collapsable={false} style={[styles.story, { width, height: width * (480 / 270), paddingTop: 24 * s, paddingHorizontal: 22 * s, paddingBottom: 20 * s }]}>
      <Text style={[styles.mono, t(9)]}>{scene.sample ? '예시 · ' : ''}{RECAP_YEAR} RECAP · {index + 1}/{total}</Text>
      {body}
      {foot}
      <Text style={[styles.brand, t(17, { letterSpacing: -0.5 * s, marginTop: 14 * s })]}>Runary</Text>
    </View>
  );
});

/**
 * 밖으로 나가는 9:16 그림(2026-12-28 지민). 카드를 88% 크기로 가운데 두고 모서리를 둥글게,
 * 둘레는 N1 미리보기와 같은 남색 그라데이션으로 채운다. 인스타 스토리 배경으로 넘겨도 카드가 떠 보인다.
 * width는 그림 전체 너비다(미리보기 204, 저장 360 → 3배 화면에서 1080×1920).
 */
export const StoryFrame = forwardRef<View, Props>(function StoryFrame({ width, ...card }, ref) {
  const height = width * (16 / 9);
  const inner = width * 0.88;
  return (
    <View ref={ref} collapsable={false} style={{ width, height, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="recap-frame" x1="0" y1="0" x2="0.35" y2="1">
            <Stop offset="0" stopColor="#1B2430" />
            <Stop offset="0.5" stopColor="#121821" />
            <Stop offset="1" stopColor="#0B0D10" />
          </LinearGradient>
        </Defs>
        <Rect width={width} height={height} fill="url(#recap-frame)" />
      </Svg>
      <View style={[styles.frameCard, { borderRadius: inner * 0.06 }]}>
        <StoryCard {...card} width={inner} />
      </View>
    </View>
  );
});

/**
 * 인스타 스토리 스티커(PRD "인스타그램 스토리 스티커 크기", 2026-12-28). 카드가 그림 전체를 채우고
 * 모서리 64px(1080 기준) 바깥은 투명, 2px 테두리로 같은 색 배경과 경계를 낸다. width 360 → 1080×1920.
 */
export const StorySticker = forwardRef<View, Props>(function StorySticker({ width, ...card }, ref) {
  const px = width / 1080;
  return (
    <View ref={ref} collapsable={false} style={{ width, backgroundColor: 'transparent' }}>
      <View style={{ borderRadius: 64 * px, overflow: 'hidden', borderWidth: 2 * px, borderColor: 'rgba(237,241,245,0.16)' }}>
        <StoryCard {...card} width={width - 4 * px} />
      </View>
    </View>
  );
});

// 시안 .story와 그 안의 글자 값
const styles = StyleSheet.create({
  story: { backgroundColor: Colors.bg, overflow: 'hidden' },
  frameCard: { overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(237,241,245,0.14)' },
  brand: { fontFamily: BRAND, color: Colors.text, textAlign: 'center' },
  mono: { fontFamily: LABEL, letterSpacing: 1, color: Colors.textMuted },
  title: { fontFamily: Fonts.sansBold, color: Colors.text },
  middle: { flex: 1, justifyContent: 'center', minHeight: 0 },
  badge: { borderWidth: 1.5, borderColor: Colors.accent, alignItems: 'center', justifyContent: 'center' },
  center: { alignItems: 'center' },
  big: { fontFamily: DISPLAY, color: Colors.text },
  unit: { fontFamily: DISPLAY, color: Colors.textMuted, letterSpacing: 0 },
  line: { fontFamily: Fonts.sansBold, color: Colors.text },
  glow: { textShadowColor: 'rgba(255,90,43,0.55)', textShadowRadius: 18, textShadowOffset: { width: 0, height: 0 } },
  statKey: { fontFamily: LABEL, letterSpacing: 0.8, color: Colors.textMuted },
  statValue: { fontFamily: Fonts.sansBold, color: Colors.text },
  chip: { backgroundColor: 'rgba(237,241,245,0.08)', justifyContent: 'center' },
  chipText: { fontFamily: Fonts.sansBold, color: Colors.text },
});
