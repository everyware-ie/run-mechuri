import { router } from 'expo-router';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { getSavedToken } from '@/lib/account';
import { tellBoardChange } from '@/lib/board-changes';
import { listenPush, syncPush } from '@/lib/push';

// FRD: docs/specs/frd/group-drawing.md §16 알림. 앱을 켜 둔 동안 한 번만 건다(_layout).
export function usePush() {
  useEffect(() => {
    void syncPush();
    // iOS 설정에서 켜고 돌아온 것도 등록한다
    const state = AppState.addEventListener('change', (now) => { if (now === 'active') void syncPush(); });
    const stop = listenPush({
      onOpen: (id) => { void (async () => {
        if (!(await getSavedToken())) return;
        router.navigate({ pathname: '/drawing/[id]', params: { id } });
        // 이미 그 화면이면 화면이 바뀌지 않으므로 새로 받게 한다
        tellBoardChange({ id, type: 'news' });
      })(); },
      onArrive: (id) => tellBoardChange({ id, type: 'news' }),
    });
    return () => { state.remove(); stop(); };
  }, []);
}
