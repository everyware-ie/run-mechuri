import AsyncStorage from '@react-native-async-storage/async-storage';

import { daysBetween, type BoardSummary } from '@/lib/runaries';

// FRD: docs/specs/frd/group-drawing.md §1 지난 러너리즈 (`완성` 표시)
// 막 끝난 것에 `완성`을 붙이고 한 번 열어 보면 뗀다. 끝난 지 이레가 넘은 것에는 붙이지 않아 오래된 것에 한꺼번에 붙지 않는다.

const KEY = 'drawing.seenEnded.v1';
const KEEP = 50;
const FRESH_DAYS = 7;

export const isFresh = (b: BoardSummary, seen: ReadonlySet<string>, today: string) =>
  !seen.has(b.id) && b.endDate < today && daysBetween(b.endDate, today) <= FRESH_DAYS;

export async function seenBoards(): Promise<Set<string>> {
  try {
    const saved: unknown = JSON.parse((await AsyncStorage.getItem(KEY)) ?? '[]');
    return new Set(Array.isArray(saved) ? saved.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}
export async function markSeen(id: string): Promise<void> {
  const seen = await seenBoards();
  if (seen.has(id)) return;
  await AsyncStorage.setItem(KEY, JSON.stringify([id, ...seen].slice(0, KEEP))).catch(() => {});
}
