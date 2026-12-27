import type { Recap } from './recap';

// 리캡 카드 문구. 숫자 규칙은 recap.ts(FRD §1~§7), 문장은 PRD "프로토타입 화면과 동작"과 시안을 따른다.

export const WEEKDAYS = ['월', '화', '수', '목', '금', '토', '일'];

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
