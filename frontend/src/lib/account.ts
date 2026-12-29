import * as SecureStore from 'expo-secure-store';

import { clearHealthConsent } from '@/lib/health-consent';
import type { NicknameError } from '@/lib/nickname';

// 로그인 FRD §3 가입과 로그인. 이름·이메일은 요청하지 않고 식별자만 쓴다(§3-3).
// Apple·카카오 모듈은 로그인할 때만 불러온다. 홈·측정 화면도 이 파일을 쓰는데, 이 모듈이 없는 앱(예: 이전 버전 바이너리)에서 함께 로드되면 앱이 시작하자마자 꺼진다.
// import()는 Jest에서 동작하지 않아 함수 안에서 require한다.
/* eslint-disable @typescript-eslint/no-require-imports */
const appleModule = () => require('expo-apple-authentication') as typeof import('expo-apple-authentication');
const kakaoCore = () => require('@react-native-kakao/core') as typeof import('@react-native-kakao/core');
const kakaoUserModule = () => require('@react-native-kakao/user') as typeof import('@react-native-kakao/user');
/* eslint-enable @typescript-eslint/no-require-imports */

export type Provider = 'apple' | 'kakao';
export type ProviderCredential = { provider: Provider; userId: string; token: string };
export type Me = { nickname: string | null; provider: 'APPLE' | 'KAKAO' };
type MeWithToken = Me & { token: string };

const API_URL = process.env.EXPO_PUBLIC_API_URL;
const KAKAO_KEY = process.env.EXPO_PUBLIC_KAKAO_NATIVE_APP_KEY;
const TOKEN_KEY = 'account.token';

/** 서버 주소가 들어간 빌드에서만 계정 입구를 보인다. 서버 배포 전까지 스토어 빌드에는 나오지 않는다. */
export const accountEnabled = !!API_URL;
/** 서버 주소. 사진처럼 앱이 직접 URL을 만들어야 하는 곳에서 쓴다. */
export const apiBase = API_URL;

let kakaoReady: Promise<void> | null = null;

const errorCode = (e: unknown) => (e as { code?: string } | null)?.code;

/** 사용자가 취소하면 null. 그 외 실패는 throw. */
export async function signInWithApple(): Promise<ProviderCredential | null> {
  const AppleAuthentication = appleModule();
  try {
    const c = await AppleAuthentication.signInAsync({ requestedScopes: [] });
    if (!c.identityToken) throw new Error('Apple identityToken이 없습니다');
    return { provider: 'apple', userId: c.user, token: c.identityToken };
  } catch (e) {
    if (errorCode(e) === 'ERR_REQUEST_CANCELED') return null;
    throw e;
  }
}

/** 카카오 SDK를 쓸 수 있게 한다. 앱 키가 없는 빌드면 false. */
export async function initKakao(): Promise<boolean> {
  if (!KAKAO_KEY) return false;
  const { initializeKakaoSDK } = kakaoCore();
  kakaoReady ??= initializeKakaoSDK(KAKAO_KEY).catch((e) => { kakaoReady = null; throw e; });
  await kakaoReady;
  return true;
}

async function kakaoUser() {
  if (!(await initKakao())) throw new Error('EXPO_PUBLIC_KAKAO_NATIVE_APP_KEY가 없습니다');
  return kakaoUserModule();
}

/** 사용자가 취소하면 null. 그 외 실패는 throw. */
export async function signInWithKakao(mode: 'default' | 'account' = 'default'): Promise<ProviderCredential | null> {
  const { login: kakaoLogin, me: kakaoMe } = await kakaoUser();
  try {
    const token = mode === 'account'
      ? await kakaoLogin({ useKakaoAccountLogin: true, prompts: ['Login'] })
      : await kakaoLogin();
    const user = await kakaoMe();
    return { provider: 'kakao', userId: String(user.id), token: token.accessToken };
  } catch (e) {
    // Cancelled: 카카오계정 화면 취소, AccessDenied: 카카오톡 동의 화면 취소
    const code = errorCode(e);
    if (code === 'Cancelled' || code === 'AccessDenied') return null;
    throw e;
  }
}

export function request(path: string, init: RequestInit & { token?: string } = {}) {
  if (!API_URL) throw new Error('EXPO_PUBLIC_API_URL이 없습니다');
  const { token, ...rest } = init;
  return fetch(`${API_URL}${path}`, {
    ...rest,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
}

/** 서버 로그인. nickname이 null이면 가입 미완료다. */
export async function loginToServer(c: ProviderCredential): Promise<{ token: string; nickname: string | null }> {
  const res = await request(c.provider === 'apple' ? '/auth/apple' : '/auth/kakao', {
    method: 'POST',
    body: JSON.stringify(c.provider === 'apple' ? { identityToken: c.token } : { accessToken: c.token }),
  });
  if (!res.ok) throw new Error(`서버 로그인 실패 ${res.status}`);
  return res.json();
}

/**
 * 토큰이 더는 유효하지 않으면 null. 네트워크 실패는 throw.
 * 서버가 새 토큰을 주므로 저장해 둔다. 30일 안에 한 번만 열어도 로그인이 이어진다(로그인 FRD §2).
 */
export async function fetchMe(token: string): Promise<Me | null> {
  const res = await request('/me', { token });
  if (res.status === 401) return null;
  if (!res.ok) throw new Error(`내 계정 조회 실패 ${res.status}`);
  const { token: renewed, ...me }: MeWithToken = await res.json();
  // 답이 늦게 오는 사이 로그아웃했거나 다른 계정으로 로그인했으면 되살리지 않는다
  if ((await getSavedToken()) === token) await saveToken(renewed);
  return me;
}

/** 기록 한 건을 올린다. 같은 기록을 다시 보내도 서버에 한 건만 남는다(§5-4). */
export async function uploadRecord(token: string, recordId: string, body: unknown): Promise<void> {
  const res = await request(`/me/records/${encodeURIComponent(recordId)}`, { method: 'PUT', token, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`기록 업로드 실패 ${res.status}`);
}

/** 규칙 위반·중복이면 error. 네트워크 실패는 throw. */
export async function saveNickname(token: string, nickname: string): Promise<{ me: Me } | { error: NicknameError }> {
  const res = await request('/me/nickname', { method: 'PUT', token, body: JSON.stringify({ nickname: nickname.trim() }) });
  if (res.status === 400 || res.status === 409) return { error: (await res.json()).code };
  if (!res.ok) throw new Error(`닉네임 저장 실패 ${res.status}`);
  return { me: await res.json() };
}

/**
 * 탈퇴(로그인 FRD §7-2). Apple 화면에서 취소하면 'cancelled'. 네트워크 실패는 throw.
 * - Apple: 토큰 해지에 쓸 code를 받으려고 Apple 로그인을 한 번 더 받는다
 * - 카카오: 앱이 카카오 SDK로 연결을 끊는다. 실패해도(카카오 로그인 만료 등) 우리 계정은 지운다
 */
export async function withdraw(token: string, provider: Me['provider']): Promise<'done' | 'cancelled'> {
  let appleAuthorizationCode: string | null = null;
  if (provider === 'APPLE') {
    const AppleAuthentication = appleModule();
    try {
      appleAuthorizationCode = (await AppleAuthentication.signInAsync({ requestedScopes: [] })).authorizationCode;
    } catch (e) {
      if (errorCode(e) === 'ERR_REQUEST_CANCELED') return 'cancelled';
      throw e;
    }
  } else {
    try {
      await (await kakaoUser()).unlink();
    } catch (e) {
      console.warn('[account] kakao unlink failed', e);
    }
  }
  const res = await request('/me', { method: 'DELETE', token, body: JSON.stringify({ appleAuthorizationCode }) });
  if (!res.ok && res.status !== 401) throw new Error(`탈퇴 실패 ${res.status}`);
  return 'done';
}

// 가입을 마친 계정의 토큰만 기기에 저장한다.
// 닉네임을 정하기 전에 나가거나 앱을 닫으면 로그인하지 않은 상태로 남고, 다음 로그인 때 닉네임 입력부터 다시 한다(§3-2 흐름).
let pendingToken: string | null = null;
export const getPendingToken = () => pendingToken;
export const setPendingToken = (token: string | null) => { pendingToken = token; };

export const getSavedToken = () => SecureStore.getItemAsync(TOKEN_KEY);
export const saveToken = (token: string) => SecureStore.setItemAsync(TOKEN_KEY, token);
export const clearSavedToken = () => SecureStore.deleteItemAsync(TOKEN_KEY);

// 로그인 관문(로그인 FRD §2). 앱을 연 뒤 한 번만 서버에 확인한다.
// 로그인하지 못했을 때 "나중에 하기"를 누르면 이번 실행은 묻지 않고, 다음에 앱을 열 때 다시 묻는다.
let sessionCheck: Promise<boolean> | null = null;
// 서버가 쉬다 깨어나는 데 20초 넘게 걸린다. 그동안 앱을 막지 않는다
const SESSION_WAIT_MS = 3_000;
const lostListeners = new Set<() => void>();
/** 저장된 로그인을 믿고 먼저 연 뒤에 서버가 거절하면 알린다. 돌려주는 함수를 부르면 그만 듣는다. */
export const onSessionLost = (tell: () => void) => { lostListeners.add(tell); return () => { lostListeners.delete(tell); }; };
let skippedThisLaunch = false;
let loggedIn = false;

/** 측정 화면 문구처럼 화면이 바로 알아야 하는 로그인 상태. 서버 확인이나 로그인이 끝나면 정해진다. */
export const isLoggedIn = () => loggedIn;

export const skipLoginThisLaunch = () => { skippedThisLaunch = true; };

/** 로그인이나 가입을 마쳤다. 토큰을 저장하고 관문을 통과시킨다. */
export async function completeLogin(token: string) {
  // 같은 아이폰에서 다른 사람이 로그인할 수 있다. 이전 사람의 저장 동의를 쓰지 않는다(FRD §5-0)
  await clearHealthConsent();
  await saveToken(token);
  setPendingToken(null);
  loggedIn = true;
  sessionCheck = Promise.resolve(true);
}

/**
 * 로그인 화면으로 보내야 하면 false.
 * 네트워크가 없어 확인하지 못하거나 답이 늦으면 저장된 토큰을 믿고 통과시킨다. 밖에서 측정을 못 하게 되면 안 된다.
 */
export function checkSession(): Promise<boolean> {
  if (!accountEnabled || skippedThisLaunch) return Promise.resolve(true);
  sessionCheck ??= (async () => {
    const token = await getSavedToken();
    if (!token) return false;
    const asked = fetchMe(token).then((me) => !!me?.nickname, (e) => { console.warn('[account] session check offline', e); return true; });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), SESSION_WAIT_MS); });
    const answer = await Promise.race([asked, late]);
    clearTimeout(timer);
    if (answer === false) { await clearSavedToken(); return false; }
    loggedIn = true;
    if (answer === null) {
      void asked.then(async (ok) => {
        if (ok || (await getSavedToken()) !== token) return;
        await forgetSession();
        lostListeners.forEach((tell) => tell());
      });
    }
    return true;
  })().catch((e) => { sessionCheck = null; throw e; });
  return sessionCheck;
}

/** 서버가 로그인을 거절했다(토큰 만료 등). 다음 확인 때 로그인 화면으로 보낸다. */
export async function forgetSession() {
  await clearSavedToken();
  loggedIn = false;
  sessionCheck = null;
}
