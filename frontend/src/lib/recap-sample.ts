import type { RecapRun } from '../../modules/health-kit-bridge/src/HealthKitBridge.types';

import type { Recap } from './recap';

// PRD "프로토타입 화면과 동작"의 가상 러너 한 명. 첫 실행(R2) 예시 카드와 기록이 없을 때(E1)의 "예시 리캡 보기"에 쓴다.
// 화면에는 항상 "예시" 표시를 붙여 개인 결과와 구분한다.
// 월별 거리·요일·시간대 횟수는 시안 막대 높이에서 거꾸로 계산한 값이다(합계 614 km·90회, 5월 82 km·11회, 토요일 26회, 6시대 31회).

const KM = [30, 34, 58, 64, 82, 48, 36, 40, 52, 62, 58, 50];
const RUNS = [6, 5, 8, 11, 11, 8, 6, 5, 7, 9, 8, 6];

export const SAMPLE_RECAP: Recap = {
  asOfDate: '2026-12-26',
  totals: { runs: 90, days: 82, distanceMeters: 614000, durationSeconds: 232080, runsWithDistance: 90, paceSecPerKm: 378, indoorRuns: 0 },
  // 예시는 경로 그림이 있어 달력(E3)을 쓰지 않는다
  runDays: [],
  monthly: KM.map((km, i) => ({ distanceMeters: km * 1000, runs: RUNS[i], durationSeconds: i === 4 ? 31020 : Math.round(km * 378) })),
  streak: { weeks: 8, startDate: '2026-03-02' },
  topMonth: { month: 5, distanceMeters: 82000, frequent: { month: 4, days: 11 } },
  when: {
    weekday: 5,
    hour: 6,
    period: '새벽',
    weekdayCounts: [8, 10, 12, 9, 7, 26, 18],
    hourCounts: [0, 0, 0, 0, 0, 6, 31, 14, 6, 0, 0, 0, 3, 0, 0, 0, 0, 0, 10, 12, 5, 3, 0, 0],
  },
  distanceMetaphor: { unit: 'full', unitMeters: 42195, times: 14, ratio: 614000 / 42195 },
  runnerType: { modifier: '꾸준한', period: '새벽' },
  longestMeters: 15200,
  featured: { firstId: 'sample-first', longestId: 'sample-longest' },
};

/** 예시의 카드 5 선택지(최신순). 날짜·거리는 시안 값이고 경로는 장식 그림을 쓴다 */
export const SAMPLE_RUNS: RecapRun[] = [
  { id: 'sample-longest', date: new Date(2026, 9, 18, 6, 5).toISOString(), distanceMeters: 15200, durationSeconds: 5746, isIndoor: false },
  { id: 'sample-first', date: new Date(2026, 0, 4, 6, 10).toISOString(), distanceMeters: 5100, durationSeconds: 1950, isIndoor: false },
];
