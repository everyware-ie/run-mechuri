import AsyncStorage from '@react-native-async-storage/async-storage';

import { getSavedToken } from '@/lib/account';
import { DrawingError, removeFromList } from '@/lib/drawing';
import { ownerOf } from '@/lib/drawing-cache';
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

/** 기기에 적어 둔 것. 러너리즈는 누가 지웠는지 함께 적는다. 다른 계정으로 지우면 지우지도 않고 지운 것으로 알게 된다. */
type Stored = DeleteTarget & { owner?: string };
const currentOwner = async () => {
  const token = await getSavedToken().catch(() => null);
  return token ? ownerOf(token) : undefined;
};
async function readStored(): Promise<Stored[]> {
  try {
    const saved: unknown = JSON.parse((await AsyncStorage.getItem(KEY)) ?? '[]');
    return Array.isArray(saved) ? saved.filter((x) => (x?.kind === 'video' || x?.kind === 'board') && typeof x.id === 'string') : [];
  } catch {
    return []; // 깨진 글이면 지울 것이 없다고 본다
  }
}
let writing: Promise<void> = Promise.resolve();
/** 지금 계정이 지울 것을 적는다. 다른 계정이 지우려던 것은 그 계정으로 다시 로그인할 때까지 남겨 둔다. */
const remember = (items: DeleteTarget[]) => (writing = writing.then(async () => {
  const owner = await currentOwner();
  const others = (await readStored()).filter((x) => x.owner !== undefined && x.owner !== owner);
  const all: Stored[] = [...others, ...items.map(({ kind, id }) => (kind === 'board' ? { kind, id, owner } : { kind, id }))];
  await (all.length > 0 ? AsyncStorage.setItem(KEY, JSON.stringify(all)) : AsyncStorage.removeItem(KEY));
}).catch(() => {}));

/** 이미 없는 것을 다시 지우라고 한 것이면 지운 것으로 본다. */
const alreadyGone = (e: unknown) => e instanceof DrawingError && (e.code === 'NO_BOARD' || e.code === 'NOT_MEMBER');

/** 로그아웃할 때마다 는다. 앞 계정의 삭제가 늦게 실패해도 다음 계정의 화면에 알리지 않는다. */
let session = 0;

async function run(items: DeleteTarget[]) {
  const mine = session;
  const failed: DeleteTarget[] = [];
  for (const item of items) {
    try {
      await (item.kind === 'video' ? deleteResult(item.id) : removeFromList(item.id));
    } catch (e) {
      if (!alreadyGone(e)) failed.push(item);
    }
  }
  if (mine !== session) return;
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

/** 로그아웃을 기다리게 하는 시간. 이보다 늦으면 적어 둔 것을 그 계정으로 다시 로그인했을 때 지운다. */
const LEAVE_WAIT_MS = 3_000;
/** 로그아웃하거나 탈퇴하기 전에 부른다. 기다리던 삭제를 이 계정으로 보내고, 다음 계정에 남기지 않는다. */
export async function leaveDeletes() {
  const boards = state.pending?.items.filter((x) => x.kind === 'board') ?? [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([commitDelete(), new Promise<void>((done) => { timer = setTimeout(done, LEAVE_WAIT_MS); })]);
  clearTimeout(timer);
  session++;
  const left = state.failed?.items.filter((x) => boards.some((b) => b.id === x.id)) ?? [];
  if (left.length > 0) await remember(left);
  set({ pending: null, failed: null, gone: new Set([...state.gone].filter((key) => key.startsWith('video:'))) });
}

/** 로그인을 확인한 뒤 한 번. 지난번에 지우지 못하고 꺼진 것 가운데 이 계정의 것을 마저 지운다. */
export async function finishStoredDeletes() {
  const owner = await currentOwner();
  let items: DeleteTarget[] = (await readStored()).filter((x) => x.kind === 'video' || x.owner === undefined || x.owner === owner)
    .map(({ kind, id }) => ({ kind, id }));
  // 읽는 사이 새로 삭제한 것이 있으면 그것은 되돌릴 시간이 남아 있다
  const waiting = new Set(state.pending?.items.map(keyOf));
  items = items.filter((x) => !waiting.has(keyOf(x)));
  if (items.length === 0) return;
  set({ gone: new Set([...state.gone, ...items.map(keyOf)]) });
  await run(items);
}
