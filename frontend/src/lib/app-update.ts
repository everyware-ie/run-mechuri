// FRD: app-update §2 App Store 조회, §3 버전 비교, §4 띄우지 않을 때, §5 선택 업데이트, §6 필수 업데이트
// App Store(한국)에 공개된 버전과 지금 앱 버전을 비교해 선택·필수 업데이트를 정한다.
// 화면 없이 계산만 두고 테스트한다. 안내 창은 components/app-update-prompt.tsx.

export const BUNDLE_ID = 'com.mechuri.runmechuri';
/** "나중에"를 누르면 이만큼 다시 띄우지 않는다 (§5 선택 업데이트) */
export const LATER_MS = 72 * 60 * 60 * 1000;
/** App Store 응답을 기다리는 시간. FRD §2 App Store 조회의 출발점 값 */
export const LOOKUP_TIMEOUT_MS = 5000;
/** 일시정지한 러닝은 시작하고 이만큼 지나면 남겨진 러닝으로 본다 (§4 띄우지 않을 때) */
export const PAUSE_GRACE_S = 6 * 60 * 60;

export type UpdateKind = 'optional' | 'required';
export type StoreInfo = { version: string; url: string; minimumOsVersion: string | null };
export type UpdateDecision = { kind: UpdateKind; version: string; url: string };

/** "1.10.0" → [1, 10, 0]. 모자란 조각은 0, 숫자가 아닌 조각이 있으면 null (§3 버전 비교) */
export function parseVersion(value: string | null | undefined): number[] | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const parts = value.trim().split('.');
  if (parts.length > 3 || parts.some(part => !/^\d+$/.test(part))) return null;
  const numbers = parts.map(Number);
  while (numbers.length < 3) numbers.push(0);
  return numbers;
}

/** a가 b보다 높으면 양수, 같으면 0, 낮으면 음수. 글자가 아니라 숫자로 비교한다 */
export function compareVersions(a: number[], b: number[]): number {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

/** 앞이나 가운데가 오르면 필수, 마지막만 오르면 선택. 높지 않으면 null */
export function updateKind(current: string, store: string): UpdateKind | null {
  const now = parseVersion(current), next = parseVersion(store);
  if (!now || !next || compareVersions(next, now) <= 0) return null;
  return next[0] !== now[0] || next[1] !== now[1] ? 'required' : 'optional';
}

/** 새 버전이 이 기기의 iOS에서 받을 수 있는지. 알 수 없으면 받을 수 있다고 본다 */
export function deviceSupports(minimumOsVersion: string | null, deviceOs: string | number | null | undefined): boolean {
  const minimum = parseVersion(minimumOsVersion), device = parseVersion(deviceOs == null ? null : String(deviceOs));
  if (!minimum || !device) return true;
  return compareVersions(device, minimum) >= 0;
}

export function decideUpdate({ current, store, deviceOs, laterAt, now }: {
  current: string | null | undefined; store: StoreInfo | null; deviceOs: string | number | null | undefined; laterAt: number | null; now: number;
}): UpdateDecision | null {
  if (!current || !store || !store.url) return null;
  const kind = updateKind(current, store.version);
  if (!kind || !deviceSupports(store.minimumOsVersion, deviceOs)) return null;
  // 필수는 "나중에"와 상관없이 띄운다 (§5 선택 업데이트)
  if (kind === 'optional' && laterAt != null && now - laterAt < LATER_MS) return null;
  return { kind, version: store.version, url: store.url };
}

/**
 * 한 번 필수로 정해진 안내는 지금 앱이 그 버전 이상이 되기 전에는 더 낮은 조회 결과로 풀지 않는다.
 * 출시 직후 App Store가 새 버전과 예전 버전을 섞어 돌려줄 때 필수 안내가 사라지지 않게 하려는 것 (§6 필수 업데이트)
 */
export function keepRequired(previous: UpdateDecision | null, next: UpdateDecision | null, current: string | null | undefined): UpdateDecision | null {
  if (previous?.kind !== 'required' || next?.kind === 'required') return next;
  const now = parseVersion(current), needed = parseVersion(previous.version);
  return now && needed && compareVersions(now, needed) < 0 ? previous : next;
}

/**
 * 러닝 때문에 안내를 미룰지 (§4 띄우지 않을 때). 측정 중과 저장 중은 미룬다. 일시정지는 시작하고 6시간 안이면 미룬다.
 * 앱이 꺼져 중단된 채 남은 러닝은 미루지 않는다. 앱을 켤 때마다 되살아나서, 미루면 필수 안내가 끝없이 뜨지 않는다
 */
export function runBlocksPrompt(summary: { status: string; started: number } | null | undefined, nowSeconds: number): boolean {
  if (!summary) return false;
  if (summary.status === 'running' || summary.status === 'saving') return true;
  if (summary.status === 'paused') return nowSeconds - summary.started < PAUSE_GRACE_S;
  return false;
}

/** 매번 시각을 붙여 기기 캐시가 예전 응답을 돌려주지 않게 한다 (§2 App Store 조회) */
export function lookupUrl(bundleId: string, now: number): string {
  return `https://itunes.apple.com/lookup?bundleId=${encodeURIComponent(bundleId)}&country=kr&t=${now}`;
}

/** lookup 응답에서 쓰는 값만 꺼낸다. 형식이 맞지 않으면 null */
export function readStoreInfo(body: unknown): StoreInfo | null {
  const result = (body as { results?: unknown[] } | null)?.results?.[0] as Record<string, unknown> | undefined;
  if (!result || typeof result.version !== 'string' || typeof result.trackViewUrl !== 'string') return null;
  return { version: result.version, url: result.trackViewUrl, minimumOsVersion: typeof result.minimumOsVersion === 'string' ? result.minimumOsVersion : null };
}

/** App Store를 조회한다. 실패, 시간 초과, 결과 없음은 모두 null (§2 App Store 조회) */
export async function fetchStoreInfo(fetcher: typeof fetch, now: number, timeoutMs = LOOKUP_TIMEOUT_MS): Promise<StoreInfo | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetcher(lookupUrl(BUNDLE_ID, now), { signal: controller.signal, headers: { 'Cache-Control': 'no-cache' } });
    if (!response.ok) return null;
    return readStoreInfo(await response.json());
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
