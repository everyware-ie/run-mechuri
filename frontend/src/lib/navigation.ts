import { router } from 'expo-router';

/** 직접 진입한 화면에는 이전 화면이 없을 수 있다. 초안은 유지한 채 홈으로 나간다. */
export function goBackOrHome() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

/** 쌓인 화면을 모두 닫고 홈 탭으로. 러닝 탭에서 시작한 영상도 홈에 저장되므로 보던 탭이 아니라 홈으로 간다. */
export function goHome() {
  if (router.canDismiss()) {
    router.dismissAll();
    router.navigate('/');
  } else router.replace('/');
}

/** 모인 화면과 초대받은 화면에서 뒤로. 링크로 바로 열려 이전 화면이 없으면 러너리즈 탭으로 간다(home-running-tabs §4). */
export function goBackOrRunaries() {
  if (router.canGoBack()) router.back();
  else router.replace('/runaries');
}

/** 쌓인 화면을 모두 닫고 러너리즈 탭으로. */
export function goRunaries() {
  if (router.canDismiss()) {
    router.dismissAll();
    router.navigate('/runaries');
  } else router.replace('/runaries');
}

/**
 * 홈부터 다시 쌓는다. 로그인 관문은 홈을 대신해 맨 아래에 깔리므로, 그 위에서 초대를 열고 로그인하면
 * 아래까지 비워야 뒤로 갔을 때 로그인 화면이 다시 나오지 않는다.
 */
export function startFromHome(tab: '/' | '/runaries' = '/') {
  if (router.canDismiss()) router.dismissAll();
  router.replace(tab);
}

/** 로그아웃·탈퇴 뒤: 쌓인 화면을 닫고 로그인 수단 선택으로. 로그인이 필수라 홈으로 가지 않는다(로그인 FRD §6, §7). */
export function goToLogin() {
  if (router.canDismiss()) router.dismissAll();
  router.replace('/account/login');
}
