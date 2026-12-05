import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'runary.quail-discovery.v1';
const SOURCES = { diary: 1, hill: 2 } as const;
const COMPLETE = SOURCES.diary | SOURCES.hill;

export type QuailSource = keyof typeof SOURCES;
type Discovery = 'first' | 'repeat' | 'unlocked' | 'complete';

let pending: Promise<unknown> = Promise.resolve();

async function readDiscoveries(): Promise<number> {
  const saved = await AsyncStorage.getItem(KEY);
  return saved === '1' || saved === '2' || saved === '3' ? Number(saved) : 0;
}

export function discoverQuail(source: QuailSource): Promise<Discovery> {
  const result = pending.then(async (): Promise<Discovery> => {
    const previous = await readDiscoveries();
    if (previous === COMPLETE) return 'complete';

    const next = previous | SOURCES[source];
    if (next === previous) return 'repeat';
    await AsyncStorage.setItem(KEY, String(next));
    return next === COMPLETE ? 'unlocked' : 'first';
  });
  pending = result.catch(() => {});
  return result;
}

export async function quailUnlocked(): Promise<boolean> {
  await pending;
  return await readDiscoveries() === COMPLETE;
}
