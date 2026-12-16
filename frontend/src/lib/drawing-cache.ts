import AsyncStorage from '@react-native-async-storage/async-storage';

import { getSavedToken } from '@/lib/account';
import { weekStartOf, type BoardView, type CellRecord } from '@/lib/drawing';

// FRD: docs/specs/frd/group-drawing.md §1 진입 (불러오는 동안)
// 운영 서버가 쉬다가 깨어나면 응답이 20초 넘게 걸린다(2026-12-16 측정). 마지막으로 받은 이번 주 목록을
// 기기에 하나만 저장해 두고 화면을 열 때 먼저 보인 뒤, 서버 응답이 오면 바꾼다.
// - 키 하나에 덮어쓴다. 쌓이지 않는다
// - 지난 주 것이면 버린다
// - 로그인 토큰이 바뀌면(로그아웃, 다른 계정) 버린다. 토큰 자체는 저장하지 않고 짧은 지문만 둔다
// - 1MB를 넘으면 경로 좌표를 빼고 저장한다. 그때 판 화면은 서버 응답을 기다린다

const KEY = 'drawing.boards.v1';
export const MAX_CACHE_CHARS = 1_000_000;

type Saved = { owner: string; week: string; boards: BoardView[] };

/** 기기 시간대의 이번 주 일요일(YYYY-MM-DD). */
export function weekKey(now: Date): string {
  const d = weekStartOf(now);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** 토큰을 그대로 두지 않으려고 쓰는 짧은 지문(FNV-1a). 보안용이 아니라 계정이 바뀌었는지 알아보는 용도다. */
export function ownerOf(token: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < token.length; i++) {
    h ^= token.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16);
}

/** 좌표가 빠진 칸이 있으면 판 화면에서 쓸 수 없다. */
export const hasRoutes = (board: BoardView) => board.cells.every((c) => c.hidden || !!c.record?.points);

/** 저장할 글. 이번 주 것만 남기고, 너무 크면 좌표를 뺀다. */
export function encodeCache(boards: BoardView[], owner: string, now: Date): string {
  const week = weekKey(now);
  const thisWeek = boards.filter((b) => b.weekStart === week);
  const full = JSON.stringify({ owner, week, boards: thisWeek } satisfies Saved);
  if (full.length <= MAX_CACHE_CHARS) return full;
  const slim = thisWeek.map((b) => ({
    ...b,
    // 카드는 거리·시간만 쓰므로 좌표를 뺀다. 좌표가 없는 칸은 hasRoutes로 걸러 판 화면에 쓰지 않는다
    cells: b.cells.map((c) => (c.record ? { ...c, record: { ...c.record, points: undefined } as unknown as CellRecord } : c)),
  }));
  return JSON.stringify({ owner, week, boards: slim } satisfies Saved);
}

/** 저장된 글을 읽는다. 다른 계정, 지난 주, 깨진 글이면 null. */
export function decodeCache(raw: string | null, owner: string, now: Date): BoardView[] | null {
  if (!raw) return null;
  try {
    const saved = JSON.parse(raw) as Saved;
    if (saved.owner !== owner || saved.week !== weekKey(now) || !Array.isArray(saved.boards)) return null;
    return saved.boards;
  } catch {
    return null;
  }
}

export async function loadCachedBoards(now = new Date()): Promise<BoardView[] | null> {
  try {
    const token = await getSavedToken();
    if (!token) return null;
    return decodeCache(await AsyncStorage.getItem(KEY), ownerOf(token), now);
  } catch {
    return null;
  }
}

export async function saveCachedBoards(boards: BoardView[], now = new Date()): Promise<void> {
  try {
    const token = await getSavedToken();
    if (!token) return;
    await AsyncStorage.setItem(KEY, encodeCache(boards, ownerOf(token), now));
  } catch {
    // 저장하지 못해도 화면은 서버 응답으로 그대로 동작한다
  }
}

/** 판 화면을 열 때 먼저 보일 것. 좌표가 빠진 채 저장됐으면 쓰지 않는다. */
export async function loadCachedBoard(id: string): Promise<BoardView | null> {
  const board = (await loadCachedBoards())?.find((b) => b.id === id) ?? null;
  return board && hasRoutes(board) ? board : null;
}

/** 판 하나를 새로 받았으면 저장된 목록에서도 바꿔 둔다. 목록에 없던 것은 넣지 않는다. */
export async function updateCachedBoard(board: BoardView): Promise<void> {
  const boards = await loadCachedBoards();
  if (!boards?.some((b) => b.id === board.id)) return;
  await saveCachedBoards(boards.map((b) => (b.id === board.id ? board : b)));
}
