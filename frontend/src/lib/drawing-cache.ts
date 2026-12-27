import AsyncStorage from '@react-native-async-storage/async-storage';

import { getSavedToken } from '@/lib/account';
import type { BoardPage, BoardView } from '@/lib/drawing';
import { isOver, koreaToday } from '@/lib/runaries';

// FRD: docs/specs/frd/group-drawing.md §1 진입 (불러오는 동안)
// 운영 서버가 쉬다가 깨어나면 응답이 20초 넘게 걸린다(2026-12-16 측정). 마지막으로 받은 목록의 첫 묶음과
// 최근에 연 것 몇 개를 기기에 두고 화면을 열 때 먼저 보인 뒤, 서버 응답이 오면 바꾼다.
// - 키마다 하나씩 덮어쓴다. 쌓이지 않는다
// - 다른 계정으로 로그인하면 버린다. 토큰 자체는 저장하지 않는다
// - 1MB를 넘지 않게 뒤의 것부터 뺀다

const LIST_KEY = 'drawing.mine.v1';
const BOARD_KEY = 'drawing.opened.v1';
/** 1.1.0까지 쓰던 이번 주 목록. 실제 좌표가 들어 있어 남겨 두지 않는다. */
const OLD_KEY = 'drawing.boards.v1';
export const MAX_CACHE_CHARS = 1_000_000;
const KEEP_BOARDS = 5;
const KEEP_ENDED_WHEN_BIG = 10;

/** 로그인 토큰 안의 계정 번호. 모르는 모양이면 null */
function accountIn(token: string): string | null {
  try {
    const body = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const { sub } = JSON.parse(atob(body.padEnd(Math.ceil(body.length / 4) * 4, '=')));
    return typeof sub === 'string' && sub ? `account-${sub}` : null;
  } catch {
    return null;
  }
}
/**
 * 누구의 것인지 알아보는 값. 토큰은 앱을 열 때마다 새로 받으므로(로그인 FRD §2) 토큰이 아니라 그 안의 계정 번호를 쓴다.
 * 계정 번호를 못 읽으면 토큰의 짧은 지문(FNV-1a)을 쓴다. 토큰을 그대로 저장하지 않는다.
 */
export function ownerOf(token: string): string {
  const account = accountIn(token);
  if (account) return account;
  let h = 0x811c9dc5;
  for (let i = 0; i < token.length; i++) {
    h ^= token.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16);
}

export function encodeList(page: BoardPage, owner: string): string {
  const full = JSON.stringify({ owner, page });
  if (full.length <= MAX_CACHE_CHARS) return full;
  const ended = page.ended.slice(0, KEEP_ENDED_WHEN_BIG);
  const last = ended[ended.length - 1];
  // 잘라 낸 뒤부터 다시 받도록 다음 자리를 마지막으로 남긴 것에 맞춘다
  const next = ended.length < page.ended.length && last ? `${last.startDate}_${last.id}` : page.next;
  return JSON.stringify({ owner, page: { ...page, ended, next } });
}
export function encodeBoards(boards: BoardView[], owner: string): string {
  let keep = boards.slice(0, KEEP_BOARDS);
  let text = JSON.stringify({ owner, boards: keep });
  while (text.length > MAX_CACHE_CHARS && keep.length > 0) {
    keep = keep.slice(0, -1);
    text = JSON.stringify({ owner, boards: keep });
  }
  return text;
}
function decode<T>(raw: string | null, owner: string, key: string): T | null {
  if (!raw) return null;
  try {
    const saved = JSON.parse(raw);
    return saved?.owner === owner && saved[key] ? saved[key] as T : null;
  } catch {
    return null;
  }
}
/** 저장된 글을 읽는다. 다른 계정이거나 깨진 글이면 null. */
export function decodeList(raw: string | null, owner: string): BoardPage | null {
  const page = decode<BoardPage>(raw, owner, 'page');
  return page && Array.isArray(page.ongoing) && Array.isArray(page.ended) ? page : null;
}
export function decodeBoards(raw: string | null, owner: string): BoardView[] {
  const boards = decode<BoardView[]>(raw, owner, 'boards');
  return Array.isArray(boards) ? boards : [];
}

async function withOwner<T>(fallback: T, work: (owner: string) => Promise<T>): Promise<T> {
  try {
    const token = await getSavedToken();
    return token ? await work(ownerOf(token)) : fallback;
  } catch {
    // 저장하거나 읽지 못해도 화면은 서버 응답으로 그대로 동작한다
    return fallback;
  }
}

export const loadCachedList = () =>
  withOwner<BoardPage | null>(null, async (owner) => decodeList(await AsyncStorage.getItem(LIST_KEY), owner));
export const saveCachedList = (page: BoardPage) => withOwner<void>(undefined, async (owner) => {
  await AsyncStorage.setItem(LIST_KEY, encodeList(page, owner));
  await AsyncStorage.removeItem(OLD_KEY);
});

/** 모인 화면을 열 때 먼저 보일 것. 끝났는지는 기기의 기간으로 다시 본다. */
export const loadCachedBoard = (id: string, today = koreaToday()) => withOwner<BoardView | null>(null, async (owner) => {
  const board = decodeBoards(await AsyncStorage.getItem(BOARD_KEY), owner).find((b) => b.id === id);
  return board ? { ...board, closed: board.closed || isOver(board, today) } : null;
});
/** 나간 것은 지운다. 초대로 다시 들어왔을 때 전에 올린 러닝이 남아 보이지 않게 한다. */
export const forgetCachedBoard = (id: string) => withOwner<void>(undefined, async (owner) => {
  const others = decodeBoards(await AsyncStorage.getItem(BOARD_KEY), owner).filter((b) => b.id !== id);
  await AsyncStorage.setItem(BOARD_KEY, encodeBoards(others, owner));
});
export const saveCachedBoard = (board: BoardView) => withOwner<void>(undefined, async (owner) => {
  const others = decodeBoards(await AsyncStorage.getItem(BOARD_KEY), owner).filter((b) => b.id !== board.id);
  await AsyncStorage.setItem(BOARD_KEY, encodeBoards([board, ...others], owner));
});
