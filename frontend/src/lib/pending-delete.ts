import AsyncStorage from '@react-native-async-storage/async-storage';

import { DrawingError, removeFromList } from '@/lib/drawing';
import { deleteResult } from '@/lib/results-store';
import { keyOf, type ArchiveItem } from '@/lib/runaries';

// FRD: docs/specs/frd/group-drawing.md §1 지난 러너리즈 (삭제와 되돌리기), common-rules §9 알림 (토스트)
// 목록에서는 바로 빼고 실제로 지우는 것은 되돌릴 시간이 지난 뒤다.
// 무엇을 지울지 기기에 적어 두어, 그 사이 앱이 꺼지면 다음에 열 때 마저 지운다.

export type DeleteTarget = Pick<ArchiveItem, 'kind' | 'id'>;
export type DeleteState = {
  /** 아직 되돌릴 수 있는 것. key는 토스트를 새로 띄울 때마다 바뀐다 */
  pending: { key: number; items: DeleteTarget[] } | null;
  /** 목록에서 뺄 것. 기다리는 것과 이미 지운 것이 함께 들어 있다 */
  gone: ReadonlySet<string>;
  /** 서버에서 지우지 못해 목록에 되돌려 놓은 것 */
  failed: { key: number; items: DeleteTarget[] } | null;
};

const KEY = 'drawing.pendingDelete.v1';
let state: DeleteState = { pending: null, gone: new Set(), failed: null };
let nextKey = 0;
const listeners = new Set<() => void>();
const set = (next: Partial<DeleteState>) => {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
};
export const deleteState = () => state;
export const onDeleteState = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

const remember = (items: DeleteTarget[]) =>
  (items.length > 0 ? AsyncStorage.setItem(KEY, JSON.stringify(items)) : AsyncStorage.removeItem(KEY)).catch(() => {});

/** 이미 없는 것을 다시 지우라고 한 것이면 지운 것으로 본다. */
const alreadyGone = (e: unknown) => e instanceof DrawingError && (e.code === 'NO_BOARD' || e.code === 'NOT_MEMBER');

async function run(items: DeleteTarget[]) {
  const failed: DeleteTarget[] = [];
  for (const item of items) {
    try {
      await (item.kind === 'video' ? deleteResult(item.id) : removeFromList(item.id));
    } catch (e) {
      if (!alreadyGone(e)) failed.push(item);
    }
  }
  if (failed.length > 0) {
    const gone = new Set(state.gone);
    failed.forEach((x) => gone.delete(keyOf(x)));
    set({ gone, failed: { key: ++nextKey, items: failed } });
  }
  // 그사이 새로 기다리는 것이 생겼으면 그것은 남겨 둔다
  await remember(state.pending?.items ?? []);
}

/** 목록에서 빼고 되돌릴 시간을 준다. 앞에 기다리던 것이 있으면 그것은 지금 지운다. */
export function requestDelete(items: DeleteTarget[]) {
  if (items.length === 0) return;
  const before = state.pending;
  set({ pending: { key: ++nextKey, items }, gone: new Set([...state.gone, ...items.map(keyOf)]), failed: null });
  // 앞의 것을 지우는 중에 앱이 꺼져도 둘 다 남아 있게 적는다
  void remember([...(before?.items ?? []), ...items]).then(() => (before ? run(before.items) : undefined));
}

export function undoDelete() {
  if (!state.pending) return;
  const gone = new Set(state.gone);
  state.pending.items.forEach((x) => gone.delete(keyOf(x)));
  set({ pending: null, gone });
  void remember([]);
}

/** 되돌릴 시간이 끝났다. 토스트가 사라지거나 앱을 벗어날 때 부른다. key가 다르면 이미 다른 것이 기다리고 있다. */
export async function commitDelete(key?: number) {
  const { pending } = state;
  if (!pending || (key !== undefined && pending.key !== key)) return;
  set({ pending: null });
  await run(pending.items);
}

export function retryDelete() {
  const { failed } = state;
  if (!failed) return;
  set({ failed: null, gone: new Set([...state.gone, ...failed.items.map(keyOf)]) });
  void remember([...(state.pending?.items ?? []), ...failed.items]).then(() => run(failed.items));
}
export const dismissFailed = (key: number) => { if (state.failed?.key === key) set({ failed: null }); };

/** 초대로 다시 들어왔다. 지우기로 한 것에서 빼고 목록에 다시 보인다. */
export function keepBoard(id: string) {
  const key = keyOf({ kind: 'board', id });
  if (!state.gone.has(key)) return;
  const gone = new Set(state.gone);
  gone.delete(key);
  const items = state.pending?.items.filter((x) => keyOf(x) !== key) ?? [];
  set({ gone, pending: state.pending && items.length > 0 ? { ...state.pending, items } : null });
  void remember(items);
}

/** 앱을 열 때 한 번. 지난번에 지우지 못하고 꺼진 것을 마저 지운다. */
export async function finishStoredDeletes() {
  let items: DeleteTarget[] = [];
  try {
    const saved: unknown = JSON.parse((await AsyncStorage.getItem(KEY)) ?? '[]');
    if (Array.isArray(saved)) items = saved.filter((x) => (x?.kind === 'video' || x?.kind === 'board') && typeof x.id === 'string');
  } catch { /* 깨진 글이면 지울 것이 없다고 본다 */ }
  // 읽는 사이 새로 삭제한 것이 있으면 그것은 되돌릴 시간이 남아 있다
  const waiting = new Set(state.pending?.items.map(keyOf));
  items = items.filter((x) => !waiting.has(keyOf(x)));
  if (items.length === 0) return;
  set({ gone: new Set([...state.gone, ...items.map(keyOf)]) });
  await run(items);
}
