import AsyncStorage from '@react-native-async-storage/async-storage';

import { accountEnabled, getSavedToken, request } from '@/lib/account';
import { getHealthConsent } from '@/lib/health-consent';
import type { CardKey } from '@/lib/recap-format';

import type { RecapRun } from '../../modules/health-kit-bridge/src/HealthKitBridge.types';
import HealthKitBridge from '../../modules/health-kit-bridge/src/HealthKitBridgeModule';

// 리캡 FRD §8 서버에 저장하는 것. 리캡에 쓴 건강 기록을 올리고, 리캡을 만든 때와 공유 창을 연 카드를 남긴다.
// 실패해도 리캡과 공유를 막지 않는다. 못 올린 기록은 다음에 리캡을 열 때 다시 올린다.
// 예시 리캡은 부르는 쪽에서 거른다.

// 올린 건강 기록 ID. 탈퇴하면 지운다(clearRecapMarks)
const UPLOADED_KEY = 'recap.uploadedRunIds';

/** 서버에 보내는 기록 한 건. 시각은 Unix 초, 실내 기록은 points가 비어 있다 */
export function toRecapUpload(run: RecapRun, coordinates: { latitude: number; longitude: number; timestamp: string }[]) {
  return {
    startedAt: Date.parse(run.date) / 1000,
    distanceMeters: run.distanceMeters,
    durationSeconds: run.durationSeconds,
    isIndoor: run.isIndoor,
    points: coordinates.map(c => ({ latitude: c.latitude, longitude: c.longitude, time: Date.parse(c.timestamp) / 1000 })),
  };
}

async function readUploaded(): Promise<Set<string>> {
  try {
    return new Set(JSON.parse((await AsyncStorage.getItem(UPLOADED_KEY)) ?? '[]'));
  } catch {
    return new Set();
  }
}

/** 리캡을 시작한 계정의 토큰. 서버가 없는 빌드면 null. 나중에 바뀐 계정으로 올리지 않게 시작할 때 잡아 둔다 */
export const recapToken = async () => (accountEnabled ? getSavedToken() : null);

let running: Promise<void> | null = null;

/** 아직 올리지 않은 기록을 한 건씩 올린다. 이미 올리는 중이면 그 작업을 기다린다 */
export function syncRecapRuns(token: string, runs: RecapRun[]): Promise<void> {
  running ??= upload(token, runs).finally(() => { running = null; });
  return running;
}

async function upload(token: string, runs: RecapRun[]) {
  // 저장에 동의한 사람의 기록만 올린다(로그인 FRD §5-0). 올리는 중에 동의를 취소해도 멈춘다
  const uploaded = await readUploaded();
  // ponytail: 한 건씩 차례로 올린다. 한 해 수백 건이면 몇 건씩 동시에 올리기
  for (const run of runs.filter(r => !uploaded.has(r.id))) {
    // 로그아웃하거나 다른 계정으로 바뀌면 멈춘다
    if ((await getSavedToken()) !== token || (await getHealthConsent('recap')) !== 'yes') return;
    try {
      const coordinates = run.isIndoor ? [] : (await HealthKitBridge.getRoute(run.id)).coordinates;
      const res = await request(`/me/recap/runs/${encodeURIComponent(run.id)}`, { method: 'PUT', token, body: JSON.stringify(toRecapUpload(run, coordinates)) });
      if (!res.ok) throw new Error(`리캡 기록 업로드 실패 ${res.status}`);
      uploaded.add(run.id);
      // 한 건마다 저장해 두어야 앱이 닫혀도 다음에 남은 것부터 이어서 올린다
      await AsyncStorage.setItem(UPLOADED_KEY, JSON.stringify([...uploaded]));
    } catch (e) {
      console.warn('[recap] upload failed', run.id, e);
    }
  }
}

/** 리캡을 만든 때(CREATED)와 공유 창을 연 카드(SHARE_OPENED). 실패하면 버린다(FRD §8). ponytail: 지표 몇 건 손실은 감수 */
export async function recordRecapEvent(token: string, kind: 'CREATED' | 'SHARE_OPENED', card?: CardKey): Promise<void> {
  try {
    await request('/me/recap/events', { method: 'POST', token, body: JSON.stringify({ kind, card }) });
  } catch (e) {
    console.warn('[recap] event failed', kind, e);
  }
}

/** 탈퇴하면 서버의 리캡 기록이 지워지므로 올린 표시도 지운다 */
export const clearRecapMarks = () => AsyncStorage.removeItem(UPLOADED_KEY);
