import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';

import { checkSession, isLoggedIn, onSessionLost } from '@/lib/account';
import { startBackup } from '@/lib/backup';
import { hasConnectedOnce, markConnectedOnce } from '@/lib/connection-store';
import { listResults } from '@/lib/results-store';

// FRD: home-and-library §4 첫 실행, account-login §2 로그인 입구

/**
 * 첫 실행 안내와 로그인을 확인했는지. 확인하기 전에는 다섯 탭을 보이지 않는다.
 * 러닝 탭에서는 확인하지 않는다(active=false). 첫 실행 안내에서 러닝을 고른 사람과 워치에서 들어온 사람을 막지 않는다.
 */
export function useHomeGate(active: boolean): boolean {
  // 방금 로그인하고 온 홈은 다시 확인하지 않는다. 시작 화면이 한 번 더 보이지 않는다
  const [ready, setReady] = useState(() => isLoggedIn());

  // 최초 확인 뒤에는 탭을 왕복해도 다시 검사하지 않는다
  useFocusEffect(useCallback(() => {
    if (ready || !active) return;
    let cancelled = false;
    (async () => {
      if (!(await hasConnectedOnce())) {
        if (cancelled) return;
        // 이 플래그가 생기기 전부터 쓰던 사람(만든 결과물이 있음)에게는 첫 실행 화면을 보여주지 않는다
        const existing = await listResults();
        if (cancelled) return;
        if (existing.length === 0) { router.replace('/connect'); return; }
        await markConnectedOnce();
      }
      // 로그인은 필수다. 서버 주소가 없는 빌드에서는 관문이 없다
      const ok = await checkSession().catch(() => false);
      if (cancelled) return;
      if (!ok) { router.replace('/account/login'); return; }
      void startBackup();
      setReady(true);
    })();
    return () => { cancelled = true; };
  }, [ready, active]));
  // 먼저 열어 둔 뒤에 서버가 로그인을 거절했다. 다시 확인해 로그인 화면으로 간다
  useEffect(() => onSessionLost(() => setReady(false)), []);

  return ready;
}
