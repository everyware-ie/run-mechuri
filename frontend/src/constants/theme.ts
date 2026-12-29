// 디자인: "1a 야간 네온" (2026-08-25 결정, 회의에서 확정) — 3안(전체 12화면 시안)의
// 색상 토큰을 옮김. UI 글꼴은 2026-09-10 요청으로 Pretendard를 사용한다.

export const Colors = {
  bg: '#0B0D10',
  bgCard: '#14181D',
  bgToast: '#1B2027', // 토스트(common-rules §9). 카드보다 한 단계 밝아 화면 위에 떠 보인다
  text: '#EDF1F5',
  textMuted: '#7C8894',
  textSub: '#A3AEB9', // 꼭 읽어야 하는 설명. 2026-12-29 회의에서 회색 글씨를 더 또렷하게 하기로 했다
  accent: '#FF5A2B',
  accentText: '#0B0D10', // accent 배경 위에 올라가는 텍스트
  border: 'rgba(237,241,245,0.09)',
  borderStrong: 'rgba(237,241,245,0.22)',
  danger: '#FF5A2B',
  // 다이어리 달력의 일요일·토요일. 평일 보조 색보다 한 단계 어둡다 (FRD: diary §2)
  weekend: '#566069',
  weekendFill: 'rgba(86,96,105,0.09)', // 같은 회색을 옅게 깔아 숫자가 묻히지 않게 한다
  // 경로 렌더링과 공유하는 색(route-preview.tsx, PresetRoute.swift와 동일)
  lineWarm: '#FFF3EC',
} as const;

export const Fonts = {
  sans: 'Pretendard_500Medium',
  sansBold: 'Pretendard_700Bold',
  mono: 'JetBrainsMono_500Medium',
} as const;

export const Radius = {
  pill: 26,
  card: 22,
  chip: 19,
} as const;

export const Spacing = {
  xs: 6,
  sm: 10,
  md: 16,
  lg: 24,
  xl: 34,
} as const;
