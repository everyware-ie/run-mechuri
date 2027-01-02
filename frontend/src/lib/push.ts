import AsyncStorage from '@react-native-async-storage/async-storage';
import type { NotificationResponse } from 'expo-notifications';

import { accountEnabled, getSavedToken, request } from '@/lib/account';

// FRD: docs/specs/frd/group-drawing.md §16 알림
// 누구에게 언제 보낼지는 서버가 정한다. 앱은 허용을 묻고, 이 기기를 알려 주고, 누르면 그 모인 화면을 연다.
// 알림 모듈이 없는 앱(이전 버전 바이너리)에서 함께 로드되면 시작하자마자 꺼진다. 쓸 때만 불러온다(account.ts와 같다).
// eslint-disable-next-line @typescript-eslint/no-require-imports
const notifications = () => require('expo-notifications') as typeof import('expo-notifications');

const ASKED_KEY = 'push.asked.v1';
const DEVICE_KEY = 'push.device.v1';
/** 처음 올린 다음과 그다음 러너리즈에서 한 번씩만 묻는다 */
const MAX_ASKS = 2;

/** 이 러너리즈에 처음 올렸을 때 물어볼지. 물어보기로 했으면 물어본 것으로 적는다. */
export async function claimPushAsk(boardId: string): Promise<boolean> {
  try {
    if ((await notifications().getPermissionsAsync()).status !== 'undetermined') return false;
    const saved: unknown = JSON.parse((await AsyncStorage.getItem(ASKED_KEY)) ?? '[]');
    const asked = Array.isArray(saved) ? saved : [];
    if (asked.length >= MAX_ASKS || asked.includes(boardId)) return false;
    await AsyncStorage.setItem(ASKED_KEY, JSON.stringify([...asked, boardId]));
    return true;
  } catch (e) {
    console.warn('[push] ask failed', e);
    return false;
  }
}

/** `알려 주세요`. iOS 허용 창을 띄우고, 허용하면 이 기기를 등록한다. */
export async function allowPush(): Promise<void> {
  try {
    await notifications().requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false } });
    await syncPush();
  } catch (e) {
    console.warn('[push] permission failed', e);
  }
}

/** 내 정보의 `알림` 줄. 아직 묻지 않았으면 'ask'. 알림 모듈이 없는 앱에서는 null이다. */
export async function pushStatus(): Promise<'on' | 'off' | 'ask' | null> {
  try {
    const { granted, status } = await notifications().getPermissionsAsync();
    return granted ? 'on' : status === 'undetermined' ? 'ask' : 'off';
  } catch {
    return null;
  }
}

// 앱으로 돌아올 때마다 같은 것을 다시 보내지 않는다
let registered = '';

/** 로그인했고 알림을 허용했으면 이 기기를 서버에 알린다. 기기 토큰이 바뀔 수 있어 앱을 열 때와 로그인할 때마다 부른다. */
export async function syncPush(): Promise<void> {
  try {
    if (!accountEnabled) return;
    const login = await getSavedToken();
    if (!login || !(await notifications().getPermissionsAsync()).granted) return;
    const device = String((await notifications().getDevicePushTokenAsync()).data);
    if (registered === `${login} ${device}`) return;
    const res = await request('/me/device', { method: 'PUT', token: login, body: JSON.stringify({ token: device }) });
    if (!res.ok) throw new Error(`기기 등록 실패 ${res.status}`);
    registered = `${login} ${device}`;
    await AsyncStorage.setItem(DEVICE_KEY, device);
  } catch (e) {
    console.warn('[push] sync failed', e);
  }
}

/** 로그아웃하기 전에 부른다. 연결이 없어 서버에서 지우지 못해도 이 기기가 더는 받지 않는다. */
export async function forgetPush(): Promise<void> {
  try {
    const [login, device] = await Promise.all([getSavedToken(), AsyncStorage.getItem(DEVICE_KEY)]);
    if (!device) return;
    registered = '';
    await AsyncStorage.removeItem(DEVICE_KEY);
    await notifications().unregisterForNotificationsAsync();
    if (!login) return;
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 3000);
    try {
      await request('/me/device', { method: 'DELETE', token: login, body: JSON.stringify({ token: device }), signal: abort.signal });
    } finally {
      clearTimeout(timer);
    }
  } catch (e) {
    console.warn('[push] forget failed', e);
  }
}

const boardIdIn = (data: unknown): string | null => {
  const id = (data as { boardId?: unknown } | null | undefined)?.boardId;
  return typeof id === 'string' && /^[\w-]{1,64}$/.test(id) ? id : null;
};
/** 애플에서 바로 온 알림은 trigger.payload에 원래 값이 있다. */
type Content = { content: { data?: unknown }; trigger: unknown };
export const boardIdOf = ({ content, trigger }: Content) =>
  boardIdIn((trigger as { payload?: unknown } | null)?.payload) ?? boardIdIn(content.data);

/** 알림을 눌렀을 때와, 앱을 쓰는 중에 왔을 때. 꺼진 앱을 알림으로 연 것도 여기서 받는다. */
export function listenPush({ onOpen, onArrive }: { onOpen: (boardId: string) => void; onArrive: (boardId: string) => void }): () => void {
  let n: ReturnType<typeof notifications>;
  try {
    n = notifications();
  } catch {
    return () => {};
  }
  // 앱을 쓰는 중에는 소리 없이 위에만 보인다
  n.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
  });
  let last = '';
  const open = (response: NotificationResponse | null) => {
    if (!response) return;
    // 꺼진 앱을 연 알림은 아래 두 길로 모두 올 수 있다
    const key = `${response.notification.request.identifier} ${response.notification.date}`;
    if (key === last) return;
    last = key;
    n.clearLastNotificationResponse();
    const id = boardIdOf(response.notification.request);
    if (id) onOpen(id);
  };
  open(n.getLastNotificationResponse());
  const subscriptions = [
    n.addNotificationResponseReceivedListener(open),
    n.addNotificationReceivedListener((arrived) => { const id = boardIdOf(arrived.request); if (id) onArrive(id); }),
  ];
  return () => subscriptions.forEach((s) => s.remove());
}
