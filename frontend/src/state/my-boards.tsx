import { useFocusEffect } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';

import { useMyBoards, type MyBoards } from '@/hooks/use-my-boards';
import { useToday } from '@/hooks/use-on-show';
import { accountEnabled, getSavedToken, isLoggedIn } from '@/lib/account';
import { deleteState, onDeleteState } from '@/lib/pending-delete';
import { koreaToday, splitByToday, type BoardSummary } from '@/lib/runaries';

// FRD: group-drawing §1 불러오는 동안, home-running-tabs §2 탭 구성
// 러너리즈 목록은 탭 바깥에서 한 번만 받는다. 홈의 내 차례 한 줄, 러너리즈 탭, 탭의 점이 같은 목록을 본다.

type Value = Pick<MyBoards, 'loading' | 'slow' | 'error' | 'moreFailed' | 'reload' | 'loadMore'> & {
  /** 목록을 한 번이라도 받았는지(기기에 있던 것도 친다) */
  known: boolean;
  /** 지난 것이 뒤에 더 있는지 */
  more: boolean;
  /** 진행 중인 것. 끝나는 날이 가까운 것이 위다 */
  ongoing: BoardSummary[];
  /** 지난 것 가운데 지우지 않은 것 */
  ended: BoardSummary[];
  /** 로그인한 계정의 토큰. 아직 읽지 않았으면 undefined, 로그인하지 않았으면 null */
  token: string | null | undefined;
  today: string;
};

const TAB_PATHS = ['/', '/internal-run', '/runaries', '/diary', '/me'];
const NONE: BoardSummary[] = [];
const nothing = () => {};
const MyBoardsContext = createContext<Value>({
  known: false, more: false, ongoing: NONE, ended: NONE, token: undefined, today: koreaToday(),
  loading: false, slow: false, error: '', moreFailed: false, reload: nothing, loadMore: nothing,
});
export const useBoards = () => useContext(MyBoardsContext);
/** 안 본 응원이 있는지. 러너리즈 탭에 점을 찍는다. */
export const useHasNewCheers = () => {
  const { ongoing, ended } = useBoards();
  return [...ongoing, ...ended].some((b) => !!b.newCheers);
};

/** ready는 로그인을 확인한 뒤다. tab은 지금 고른 탭의 경로다. */
export function MyBoardsProvider({ ready, tab, children }: { ready: boolean; tab: string; children: ReactNode }) {
  const today = useToday();
  const [token, setToken] = useState<string | null | undefined>(undefined);
  // 로그인 확인이 끝나기 전에 읽으면 로그인하지 않은 것으로 남아 소개가 잠깐 비친다
  useFocusEffect(useCallback(() => {
    if (!ready) return;
    let alive = true;
    getSavedToken().then((value) => { if (alive) setToken(isLoggedIn() ? value : null); }, () => { if (alive) setToken(null); });
    return () => { alive = false; };
  }, [ready]));

  // 로그인한 뒤에만 목록을 묻는다
  const { page, loading, slow, error, moreFailed, reload, loadMore } = useMyBoards(ready && accountEnabled && !!token);
  // 홈이나 러너리즈 탭으로 오면 새로 받는다. 다른 탭에서는 받던 것을 이어 간다
  const last = useRef(tab);
  useEffect(() => {
    // 탭 위에 연 화면의 경로는 세지 않는다. 거기서 돌아온 것은 useMyBoards가 안다
    if (last.current === tab || !TAB_PATHS.includes(tab)) return;
    last.current = tab;
    if (tab === '/' || tab === '/runaries') reload();
  }, [tab, reload]);

  const { gone } = useSyncExternalStore(onDeleteState, deleteState);
  const value = useMemo((): Value => {
    const { ongoing, ended } = splitByToday(page?.ongoing ?? NONE, page?.ended ?? NONE, today);
    return {
      known: !!page, more: !!page?.next, ongoing, ended: ended.filter((b) => !gone.has(`board:${b.id}`)),
      token, today, loading, slow, error, moreFailed, reload, loadMore,
    };
  }, [page, today, gone, token, loading, slow, error, moreFailed, reload, loadMore]);
  return <MyBoardsContext.Provider value={value}>{children}</MyBoardsContext.Provider>;
}
