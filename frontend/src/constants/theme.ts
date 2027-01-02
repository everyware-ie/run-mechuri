// 디자인: "1a 야간 네온" (2026-08-25 결정, 회의에서 확정) — 3안(전체 12화면 시안)의
// 색상 토큰을 옮김. UI 글꼴은 2026-09-10 요청으로 Pretendard를 사용한다.

export const Colors = {
  bg: '#0B0D10',
  // 박스와 회색 글씨는 2027-01-02에 한 단계 밝혔다(common-rules §11 글씨와 색)
  bgCard: '#1D242C',
  bgRaised: '#2A323B', // 카드보다 한 단계 밝다. 토스트와 카드 위의 버튼
  text: '#EDF1F5',
  textMuted: '#A9B4BF',
  accent: '#FF5A2B',
  accentText: '#0B0D10', // accent 배경 위에 올라가는 텍스트
  // 한 화면에 꽉 채운 주황 버튼은 하나만 둔다. 나머지는 옅은 주황 바탕이다(home-running-tabs §2)
  accentSoft: 'rgba(255,90,43,0.16)',
  accentSoftText: '#FF9A7A',
  border: 'rgba(237,241,245,0.09)',
  borderStrong: 'rgba(237,241,245,0.22)',
  danger: '#FF5A2B',
  // 다이어리 달력의 일요일·토요일. 평일 보조 색보다 한 단계 어둡다 (FRD: diary §2)
  weekend: '#8A96A2',
  weekendFill: 'rgba(138,150,162,0.09)', // 같은 회색을 옅게 깔아 숫자가 묻히지 않게 한다
  // 경로 렌더링과 공유하는 색(route-preview.tsx, PresetRoute.swift와 동일)
  lineWarm: '#FFF3EC',
} as const;

export const Fonts = {
  sans: 'Pretendard_500Medium',
  sansBold: 'Pretendard_700Bold',
  mono: 'JetBrainsMono_500Medium',
} as const;

/** 글씨 크기. 이 여섯 안에서 고른다(common-rules §11 글씨와 색). 거리처럼 크게 보이는 숫자는 따르지 않는다. */
export const FontSize = {
  title: 30,
  group: 22,
  name: 18,
  body: 16,
  note: 14,
  badge: 12,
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
