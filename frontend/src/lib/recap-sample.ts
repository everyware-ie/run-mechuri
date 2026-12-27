import type { Recap } from './recap';

// PRD "프로토타입 화면과 동작"의 가상 러너 한 명. 첫 실행(R2) 예시 카드와 기록이 없을 때(E1)의 "예시 리캡 보기"에 쓴다.
// 화면에는 항상 "예시" 표시를 붙여 개인 결과와 구분한다.
// 월별 거리는 합계 614 km, 5월 82 km·11회, 4월 11일(가장 자주 뛴 달)에 맞춰 채운 값이다.

const KM = [38, 34, 56, 64, 82, 58, 40, 36, 52, 68, 50, 36];
const RUNS = [6, 5, 8, 11, 11, 8, 6, 5, 7, 9, 8, 6];

export const SAMPLE_RECAP: Recap = {
  asOfDate: '2026-12-26',
  totals: { runs: 90, days: 82, distanceMeters: 614000, durationSeconds: 232080, runsWithDistance: 90, paceSecPerKm: 378, indoorRuns: 0 },
  monthly: KM.map((km, i) => ({ distanceMeters: km * 1000, runs: RUNS[i], durationSeconds: i === 4 ? 31020 : Math.round(km * 378) })),
  streak: { weeks: 8, startDate: '2026-03-02' },
  topMonth: { month: 5, distanceMeters: 82000, frequent: { month: 4, days: 11 } },
  when: {
    weekday: 5,
    hour: 6,
    period: '새벽',
    weekdayCounts: [11, 10, 12, 11, 9, 22, 15],
    hourCounts: [0, 0, 0, 0, 0, 8, 34, 14, 6, 0, 0, 0, 3, 0, 0, 0, 0, 0, 9, 8, 5, 3, 0, 0],
  },
  distanceMetaphor: { unit: 'full', unitMeters: 42195, times: 14, ratio: 614000 / 42195 },
  runnerType: { modifier: '꾸준한', period: '새벽' },
  featured: { firstId: 'sample-first', longestId: 'sample-longest' },
};
