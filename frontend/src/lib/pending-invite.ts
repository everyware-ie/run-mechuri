import AsyncStorage from '@react-native-async-storage/async-storage';

// FRD: docs/specs/frd/group-drawing.md §3 초대받은 화면 (로그인에서 이어지기)
// 로그인하기 전에 `함께할게요`를 누르면 그 초대를 하루 동안 기억한다. 로그인하는 사이 앱이 닫혀도 다음에 열면 이어진다.

const KEY = 'drawing.pendingInvite.v1';
const KEEP_MS = 86_400_000;
export type PendingInvite = { id: string; title: string };

export async function savePendingInvite(invite: PendingInvite, now = Date.now()) {
  await AsyncStorage.setItem(KEY, JSON.stringify({ ...invite, at: now })).catch(() => {});
}
export async function getPendingInvite(now = Date.now()): Promise<PendingInvite | null> {
  try {
    const saved = JSON.parse((await AsyncStorage.getItem(KEY)) ?? 'null');
    if (typeof saved?.id !== 'string' || typeof saved.at !== 'number' || now - saved.at > KEEP_MS) return null;
    return { id: saved.id, title: String(saved.title ?? '') };
  } catch {
    return null;
  }
}
export async function clearPendingInvite() {
  await AsyncStorage.removeItem(KEY).catch(() => {});
}
