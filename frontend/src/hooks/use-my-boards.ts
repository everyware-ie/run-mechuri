import { useCallback, useEffect, useRef, useState } from 'react';

import { useOnShow } from '@/hooks/use-on-show';
import { onBoardChange } from '@/lib/board-changes';
import { SLOW_AFTER_MS, errorText, myBoards, type BoardPage } from '@/lib/drawing';
import { loadCachedList, saveCachedList } from '@/lib/drawing-cache';
import { mergeFirstPage, type BoardSummary } from '@/lib/runaries';

// FRD: docs/specs/frd/group-drawing.md §1 진입 (지난 러너리즈, 불러오는 동안)
// 전에 받은 목록이 있으면 먼저 보이고, 서버 응답이 오면 바꾼다. 끝난 것은 아래로 내리면 이어서 받는다.

export type MyBoards = {
  /** null이면 아직 아무것도 모른다(저장된 목록도 응답도 없다). 이때만 빈 자리 모양을 보인다 */
  page: BoardPage | null;
  /** 서버에서 새로 받는 중이다 */
  loading: boolean;
  /** 받는 데 SLOW_AFTER_MS보다 오래 걸리고 있다 */
  slow: boolean;
  /** 마지막 요청이 실패했을 때의 문구. 성공하면 빈 글 */
  error: string;
  /** 이어서 받다가 실패했다 */
  moreFailed: boolean;
  reload: () => void;
  loadMore: () => void;
};

export function useMyBoards(enabled = true): MyBoards {
  const [page, setPage] = useState<BoardPage | null>(null);
  const [loading, setLoading] = useState(false);
  const [slow, setSlow] = useState(false);
  const [error, setError] = useState('');
  const [moreFailed, setMoreFailed] = useState(false);
  /** 새로 받는 중에 끝까지 내렸다. 다 받으면 이어서 받는다 */
  const [wanted, setWanted] = useState(false);
  const run = useRef(0);
  const loadingMore = useRef(false);

  const load = useCallback(() => {
    if (!enabled) return () => {};
    const mine = ++run.current;
    const alive = () => run.current === mine;
    setLoading(true);
    setSlow(false);
    setError('');
    setMoreFailed(false);
    const timer = setTimeout(() => { if (alive()) setSlow(true); }, SLOW_AFTER_MS);
    // 저장된 목록은 응답보다 늦게 읽히면 쓰지 않는다
    void loadCachedList().then((cached) => {
      if (alive() && cached) setPage((now) => now ?? cached);
    });
    myBoards()
      .then((fresh) => {
        if (!alive()) return;
        setPage((now) => mergeFirstPage(now, fresh));
        void saveCachedList(fresh);
      })
      .catch((e) => { if (alive()) setError(errorText(e)); })
      .finally(() => {
        clearTimeout(timer);
        if (alive()) { setLoading(false); setSlow(false); }
      });
    return () => { clearTimeout(timer); run.current++; };
  }, [enabled]);
  useOnShow(load);

  const next = page?.next ?? null;
  const loadMore = useCallback(() => {
    if (!next || loadingMore.current) return;
    // 처음 묶음을 새로 받는 중이면 이어질 자리가 바뀔 수 있어 기다린다. 목록은 길이가 그대로면 다시 부르지 않으므로 기억해 둔다
    if (loading) { setWanted(true); return; }
    loadingMore.current = true;
    setWanted(false);
    setMoreFailed(false);
    const mine = run.current;
    myBoards(next)
      .then((more) => {
        if (run.current !== mine) return;
        setPage((now) => (now && now.next === next
          ? { ...now, ended: [...now.ended, ...more.ended.filter((b) => !now.ended.some((x) => x.id === b.id))], next: more.next }
          : now));
      })
      .catch(() => { if (run.current === mine) setMoreFailed(true); })
      .finally(() => {
        loadingMore.current = false;
        // 받는 사이 처음 묶음을 새로 받아서 버렸다. 새 자리에서 다시 받는다
        if (run.current !== mine) setWanted(true);
      });
  }, [next, loading]);
  useEffect(() => { if (wanted && !loading && !error) loadMore(); }, [wanted, loading, error, loadMore]);

  // 다른 화면에서 바꾼 것을 서버에서 다시 받기 전에 바로 보인다
  useEffect(() => onBoardChange((change) => {
    const apply = (list: BoardSummary[]) => (change.type === 'left' ? list.filter((b) => b.id !== change.id)
      : list.map((b) => (b.id !== change.id ? b
        : change.type === 'name' ? { ...b, name: change.name } : change.type === 'cheersSeen' ? { ...b, newCheers: 0 } : b)));
    setPage((now) => now && { ...now, ongoing: apply(now.ongoing), ended: apply(now.ended) });
  }), []);

  const reload = useCallback(() => { load(); }, [load]);
  return { page, loading, slow, error, moreFailed, reload, loadMore };
}
