import { compareVersions, decideUpdate, deviceSupports, fetchStoreInfo, keepRequired, LATER_MS, lookupUrl, parseVersion, PAUSE_GRACE_S, readStoreInfo, runBlocksPrompt, updateKind, type StoreInfo } from './app-update';

const store = (version: string, minimumOsVersion: string | null = '17.0'): StoreInfo => ({ version, url: 'https://apps.apple.com/kr/app/runary/id1', minimumOsVersion });

test('versions split into numbers, missing parts become 0, anything else is ignored', () => {
  expect(parseVersion('1.0.2')).toEqual([1, 0, 2]);
  expect(parseVersion('1.1')).toEqual([1, 1, 0]);
  expect(parseVersion(' 2 ')).toEqual([2, 0, 0]);
  expect(parseVersion('1.0.2-beta')).toBeNull();
  expect(parseVersion('1.0.0.1')).toBeNull();
  expect(parseVersion('')).toBeNull();
  expect(parseVersion(null)).toBeNull();
});

test('versions compare as numbers, so 1.10.0 is newer than 1.9.0', () => {
  expect(compareVersions([1, 10, 0], [1, 9, 0])).toBeGreaterThan(0);
  expect(compareVersions([1, 0, 2], [1, 0, 2])).toBe(0);
  expect(compareVersions([1, 0, 2], [1, 1, 0])).toBeLessThan(0);
});

test('a raised first or middle number is required, only the last number is optional', () => {
  expect(updateKind('1.0.2', '1.0.3')).toBe('optional');
  expect(updateKind('1.0.2', '1.1.0')).toBe('required');
  expect(updateKind('1.9.0', '1.10.0')).toBe('required');
  expect(updateKind('1.1.0', '2.0.0')).toBe('required');
  expect(updateKind('1.0.2', '1.0.2')).toBeNull();
  expect(updateKind('1.0.3', '1.0.2')).toBeNull(); // 심사 중이거나 공개 전인 버전
  expect(updateKind('1.0.2', 'abc')).toBeNull();
});

test('an update this iPhone cannot install is never shown', () => {
  expect(deviceSupports('17.0', '26.5')).toBe(true);
  expect(deviceSupports('27.0', '26.5')).toBe(false);
  expect(deviceSupports('17.0', 17)).toBe(true);
  expect(deviceSupports(null, '26.5')).toBe(true);
});

test('later holds an optional update for three days but never a required one', () => {
  const now = 1_800_000_000_000;
  const base = { current: '1.0.2', deviceOs: '26.5', now };
  expect(decideUpdate({ ...base, store: store('1.0.3'), laterAt: null })).toEqual({ kind: 'optional', version: '1.0.3', url: store('1.0.3').url });
  expect(decideUpdate({ ...base, store: store('1.0.3'), laterAt: now - LATER_MS + 1000 })).toBeNull();
  expect(decideUpdate({ ...base, store: store('1.0.3'), laterAt: now - LATER_MS })?.kind).toBe('optional');
  expect(decideUpdate({ ...base, store: store('1.1.0'), laterAt: now - 1000 })?.kind).toBe('required');
  expect(decideUpdate({ ...base, store: store('1.1.0', '30.0'), laterAt: null })).toBeNull();
  expect(decideUpdate({ ...base, store: null, laterAt: null })).toBeNull();
  expect(decideUpdate({ ...base, current: null, store: store('1.1.0'), laterAt: null })).toBeNull();
});

test('the lookup asks the Korean store with a fresh address every time', () => {
  const url = lookupUrl('com.mechuri.runmechuri', 123);
  expect(url).toBe('https://itunes.apple.com/lookup?bundleId=com.mechuri.runmechuri&country=kr&t=123');
  expect(lookupUrl('com.mechuri.runmechuri', 124)).not.toBe(url);
});

test('only the version, store page and minimum iOS are read from the answer', () => {
  expect(readStoreInfo({ resultCount: 1, results: [{ version: '1.0.3', trackViewUrl: 'https://apps.apple.com/x', minimumOsVersion: '17.0', releaseNotes: '...' }] }))
    .toEqual({ version: '1.0.3', url: 'https://apps.apple.com/x', minimumOsVersion: '17.0' });
  expect(readStoreInfo({ resultCount: 0, results: [] })).toBeNull();
  expect(readStoreInfo({ results: [{ version: 3 }] })).toBeNull();
  expect(readStoreInfo(null)).toBeNull();
});

test('a failed, empty or slow lookup gives nothing', async () => {
  const ok = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ results: [{ version: '1.0.3', trackViewUrl: 'https://apps.apple.com/x', minimumOsVersion: '17.0' }] }) });
  await expect(fetchStoreInfo(ok as unknown as typeof fetch, 1)).resolves.toEqual({ version: '1.0.3', url: 'https://apps.apple.com/x', minimumOsVersion: '17.0' });
  expect(ok.mock.calls[0][0]).toContain('country=kr');
  const notOk = jest.fn().mockResolvedValue({ ok: false, json: async () => ({}) });
  await expect(fetchStoreInfo(notOk as unknown as typeof fetch, 1)).resolves.toBeNull();
  const offline = jest.fn().mockRejectedValue(new TypeError('Network request failed'));
  await expect(fetchStoreInfo(offline as unknown as typeof fetch, 1)).resolves.toBeNull();
  jest.useFakeTimers();
  const slow = jest.fn((_url: string, init: { signal: AbortSignal }) => new Promise((_resolve, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted')))));
  const pending = fetchStoreInfo(slow as unknown as typeof fetch, 1, 5000);
  jest.advanceTimersByTime(5000);
  await expect(pending).resolves.toBeNull();
  jest.useRealTimers();
});

test('a required prompt stays until the app catches up, even if the store answers an older version', () => {
  const required = { kind: 'required' as const, version: '1.1.0', url: 'https://apps.apple.com/x' };
  expect(keepRequired(required, null, '1.0.2')).toBe(required);
  expect(keepRequired(required, { kind: 'optional', version: '1.0.3', url: 'u' }, '1.0.2')).toBe(required);
  expect(keepRequired(required, null, '1.1.0')).toBeNull();
  const newer = { kind: 'required' as const, version: '1.2.0', url: 'u' };
  expect(keepRequired(required, newer, '1.0.2')).toBe(newer);
  expect(keepRequired(null, null, '1.0.2')).toBeNull();
  expect(keepRequired({ kind: 'optional', version: '1.0.3', url: 'u' }, null, '1.0.2')).toBeNull();
});

test('only a live or saving run and a recent pause hold the prompt, not a run left behind', () => {
  const now = 1_800_000_000;
  expect(runBlocksPrompt(null, now)).toBe(false);
  expect(runBlocksPrompt({ status: 'running', started: now - 3 * PAUSE_GRACE_S }, now)).toBe(true);
  expect(runBlocksPrompt({ status: 'saving', started: now - 60 }, now)).toBe(true);
  expect(runBlocksPrompt({ status: 'paused', started: now - 60 * 60 }, now)).toBe(true);
  expect(runBlocksPrompt({ status: 'paused', started: now - PAUSE_GRACE_S }, now)).toBe(false);
  expect(runBlocksPrompt({ status: 'interrupted', started: now - 60 }, now)).toBe(false);
});
