import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

import { SLOW_AFTER_MS, currentBoards, errorText, type BoardView } from '@/lib/drawing';
import { loadCachedBoards, saveCachedBoards } from '@/lib/drawing-cache';

// FRD: docs/specs/frd/group-drawing.md §1 진입 (불러오는 동안)
// 보관함 카드와 전체 보기가 함께 쓴다. 전에 받은 목록이 있으면 먼저 보이고, 서버 응답이 오면 바꾼다.

export type CurrentBoards = {
  /** null이면 아직 아무것도 모른다(저장된 목록도 응답도 없다). 이때만 빈 자리 모양을 보인다 */
  boards: BoardView[] | null;
  /** 서버에서 새로 받는 중이다 */
  loading: boolean;
  /** 받는 데 SLOW_AFTER_MS보다 오래 걸리고 있다 */
  slow: boolean;
  /** 마지막 요청이 실패했을 때의 문구. 성공하면 빈 글 */
  error: string;
  reload: () => void;
};

export function useCurrentBoards(enabled = true): CurrentBoards {
  const [boards, setBoards] = useState<BoardView[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [slow, setSlow] = useState(false);
  const [error, setError] = useState('');
  const run = useRef(0);

  const load = useCallback(() => {
    if (!enabled) return () => {};
    const mine = ++run.current;
    const alive = () => run.current === mine;
    setLoading(true);
    setSlow(false);
    setError('');
    const timer = setTimeout(() => { if (alive()) setSlow(true); }, SLOW_AFTER_MS);
    // 저장된 목록은 응답보다 늦게 읽히면 쓰지 않는다
    void loadCachedBoards().then((cached) => {
      if (alive() && cached) setBoards((now) => now ?? cached);
    });
    currentBoards()
      .then((fresh) => {
        if (!alive()) return;
        setBoards(fresh);
        void saveCachedBoards(fresh);
      })
      .catch((e) => { if (alive()) setError(errorText(e)); })
      .finally(() => {
        clearTimeout(timer);
        if (alive()) { setLoading(false); setSlow(false); }
      });
    return () => { clearTimeout(timer); run.current++; };
  }, [enabled]);

  useFocusEffect(load);
  return { boards, loading, slow, error, reload: () => { load(); } };
}
