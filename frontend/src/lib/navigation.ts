import { router } from 'expo-router';

import { getPendingInvite } from '@/lib/pending-invite';

/** 직접 진입한 화면에는 이전 화면이 없을 수 있다. 초안은 유지한 채 홈으로 나간다. */
export function goBackOrHome() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

/** 쌓인 화면을 모두 닫고 홈으로. 로그인 관문처럼 홈이 스택에 없으면 홈으로 교체한다. */
export function goHome() {
  if (router.canDismiss()) router.dismissAll();
  else router.replace('/');
}

/**
 * 로그인이나 가입을 마친 뒤. 초대에서 왔으면 초대 화면으로 돌아가 이어서 함께한다(합동 그리기 FRD §3).
 * 초대 화면이 스택에 없으면(로그인하는 사이 앱이 꺼졌다) 홈이 기억해 둔 초대를 연다.
 */
export async function goAfterLogin() {
  if (await getPendingInvite() && router.canGoBack()) router.back();
  else goHome();
}

/** 로그아웃·탈퇴 뒤: 쌓인 화면을 닫고 로그인 수단 선택으로. 로그인이 필수라 홈으로 가지 않는다(로그인 FRD §6, §7). */
export function goToLogin() {
  if (router.canDismiss()) router.dismissAll();
  router.replace('/account/login');
}
