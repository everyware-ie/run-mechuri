import { useCallback, useRef, useState } from 'react';

import { useOnShow } from '@/hooks/use-on-show';
import { getSavedToken } from '@/lib/account';
import { cheersSent } from '@/lib/cheer';
import { DrawingError, errorText, getBoard, type BoardView } from '@/lib/drawing';
import { forgetCachedBoard, loadCachedBoard, saveCachedBoard } from '@/lib/drawing-cache';

// FRD: docs/specs/frd/group-drawing.md §1 불러오는 동안, §4 모인 화면
// 기기에 둔 것이 있으면 먼저 보이고, 서버 응답이 오면 바꾼다. 화면이나 앱에 돌아올 때마다 새로 받는다.

/** 달라진 것이 없으면 보던 것을 그대로 둔다. 앱에 돌아올 때마다 경로를 처음부터 다시 그리지 않는다. */
const keepSame = (next: BoardView) => (now: BoardView | null) => (now && JSON.stringify(now) === JSON.stringify(next) ? now : next);

export function useBoard(id: string, read: (id: string) => Promise<BoardView> = getBoard) {
  const [board, setBoard] = useState<BoardView | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState('');
  const run = useRef(0);

  const load = useCallback(async () => {
    const mine = ++run.current;
    const alive = () => run.current === mine;
    setError('');
    try {
      const saved = await getSavedToken();
      const cached = await loadCachedBoard(id);
      if (!alive()) return;
      setToken(saved);
      if (cached) setBoard(keepSame(cached));
      // 방금 누른 응원이 아직 가는 중이면 그 뒤에 받는다. 눌렀던 것이 사라졌다 나타나지 않는다
      await cheersSent();
      const fresh = await read(id);
      if (!alive()) return;
      setBoard(keepSame(fresh));
      void saveCachedBoard(fresh);
    } catch (e) {
      if (!alive()) return;
      setError(errorText(e));
      // 이미 나갔거나 없어진 것은 기기에 둔 것도 보이지 않는다
      if (e instanceof DrawingError && (e.status === 403 || e.status === 404)) { setBoard(null); void forgetCachedBoard(id); }
    }
  }, [id, read]);
  useOnShow(useCallback(() => {
    void load();
    return () => { run.current++; };
  }, [load]));

  /** 내가 바꾼 모습을 바로 보인다. 받는 중이던 옛 응답은 버린다. */
  const show = useCallback((next: BoardView) => {
    run.current++;
    setBoard(next);
    void saveCachedBoard(next);
  }, []);
  return { board, token, error, reload: load, show };
}
