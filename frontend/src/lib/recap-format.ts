import type { RecapRun } from '../../modules/health-kit-bridge/src/HealthKitBridge.types';

import type { Recap } from './recap';

// 리캡 카드 문구. 숫자 규칙은 recap.ts(FRD §1~§7), 문장은 PRD "프로토타입 화면과 동작"과 시안을 따른다.

export const WEEKDAYS = ['월', '화', '수', '목', '금', '토', '일'];

/** 카드 순서. 가장 많이 달린 달·언제 달렸나는 계산 결과가 없으면 빠진다 */
export type CardKey = 'total' | 'month' | 'when' | 'metaphor' | 'route' | 'type' | 'summary';
/** 카드 5에 남길 날(FRD §7) */
export type RecapPick = 'longest' | 'first' | 'custom';

/** 100 km부터는 정수, 그 아래는 소수 한 자리(.0은 뺀다). 시안: 614 km, 15.2 km, 82 km */
export function formatKm(meters: number): string {
  const km = meters / 1000;
  return km >= 99.95 ? String(Math.round(km)) : String(Number(km.toFixed(1)));
}

export function formatDuration(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  const h = Math.floor(minutes / 60);
  return h > 0 ? `${h}시간 ${minutes % 60}분` : `${minutes}분`;
}

/** 공유 이미지의 TIME 칸(시안 S2 '64:28') */
export function formatClock(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;
}

/** N1 미리보기의 운동 시간(시안 '1:35:46') */
export function formatHms(seconds: number): string {
  const total = Math.round(seconds);
  return `${Math.floor(total / 3600)}:${String(Math.floor(total / 60) % 60).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

export function formatPace(secPerKm: number): string {
  const total = Math.round(secPerKm);
  return `${Math.floor(total / 60)}′${String(total % 60).padStart(2, '0')}″/km`;
}

/** 'YYYY-MM-DD' 또는 ISO 시각. ISO 시각은 기기 현지 날짜로 읽는다(FRD §1) */
export function monthDay(value: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [, m, d] = value.split('-').map(Number);
    return `${m}월 ${d}일`;
  }
  const date = new Date(value);
  return `${date.getMonth() + 1}월 ${date.getDate()}일`;
}

/** §2: 가장 긴 기간이 1주뿐이면 '연속' 대신 실제로 뛴 날짜 */
export function streakLine(streak: Recap['streak']): string {
  return streak.weeks >= 2 ? `${monthDay(streak.startDate)}부터 ${streak.weeks}주 연속 뛰었어요.` : `${monthDay(streak.startDate)}에 뛰었어요.`;
}

const UNIT_NAME = { full: '마라톤 풀코스', half: '하프 마라톤', '5k': '5 km' } as const;

/** §5. 5 km에도 못 미치면 FRD에 규칙이 없어 배수로 쓴다 */
export function metaphorLine(totalMeters: number, m: Recap['distanceMetaphor']): { text: string; big: string } {
  const km = `${formatKm(totalMeters)} km`;
  if (m.times === 0) {
    const ratio = m.ratio.toFixed(1);
    return { text: `${km}, ${UNIT_NAME[m.unit]}의 ${ratio}배를 달린 거리예요.`, big: `×${ratio}` };
  }
  const particle = m.unit === 'half' ? '을' : '를';
  return { text: `${km}, ${UNIT_NAME[m.unit]}${particle} ${m.times}번 넘게 달린 거리예요.`, big: `×${m.times}` };
}

/** 카드 5 제목의 둘째 줄. 시안은 가장 멀리 달린 날만 있어 나머지는 채운 문구다 */
export function routeHeadline(kind: RecapPick, dayKm: string): string {
  return kind === 'longest' ? `2026년 가장 멀리 달린 ${dayKm} km.` : kind === 'first' ? `2026년 첫 러닝 ${dayKm} km.` : `내가 고른 날 ${dayKm} km.`;
}

export function runnerTitle(type: Recap['runnerType']): string {
  return [type.modifier, type.period, '러너'].filter(Boolean).join(' ');
}

/** §6 카드에 짧게 보여 주는 근거: 고른 수식어의 조건과 시간대 */
export function runnerChips(recap: Recap): string[] {
  const chips: string[] = [];
  const { modifier } = recap.runnerType;
  if (modifier === '꾸준한') chips.push(`${recap.streak.weeks}주 연속`);
  if (modifier === '멀리 가는') chips.push(`한 번에 ${formatKm(recap.longestMeters)} km`);
  if (modifier === '부지런한') chips.push(`${recap.totals.days}일`);
  if (recap.when && recap.runnerType.period) chips.push(`${recap.when.period} ${recap.when.hour}시대`);
  return chips;
}

/**
 * PRD "언제까지 무엇을 내나": 게시 본문의 '내 리캡 만들기' 링크는 App Store 캠페인 링크(ct=)다.
 * ponytail: 캠페인을 App Store Connect에 묶는 공급자 토큰(pt=)은 아직 받지 못했다 [확인 필요]
 */
export const RECAP_STORE_URL = 'https://apps.apple.com/app/id6807295594?ct=recap2026&mt=8';

/** 공유 창의 '함께 올릴 본문'. 모든 카드가 PRD의 카드 5 문구 하나를 쓴다(2026-12-27) */
export function shareText(recap: Recap, runs: RecapRun[]): string {
  const longest = runs.find(r => r.id === recap.featured.longestId);
  const total = formatKm(recap.totals.distanceMeters);
  const line = longest?.distanceMeters ? `2026년 ${total} km. 제일 멀리 달린 날은 ${monthDay(longest.date)} ${formatKm(longest.distanceMeters)} km 🏃`
    : recap.totals.distanceMeters > 0 ? `2026년 ${total} km를 달렸어요 🏃`
    : `2026년에 ${recap.totals.days}일을 달렸어요 🏃`;
  return `${line}\n내 리캡 만들기 ${RECAP_STORE_URL}`;
}
