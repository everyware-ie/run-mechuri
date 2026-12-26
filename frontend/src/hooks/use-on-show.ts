import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { AppState } from 'react-native';

import { koreaToday } from '@/lib/runaries';

// FRD: docs/specs/frd/group-drawing.md §1 불러오는 동안, §4 모인 화면

/**
 * 화면이 보일 때마다 부른다. 다른 화면에 갔다 왔을 때와, 이 화면을 보다가 앱을 나갔다 왔을 때다.
 * 알림 센터를 내리거나 권한 창이 떴다 닫힌 것은 나갔다 온 것으로 보지 않는다.
 */
export function useOnShow(work: () => void | (() => void)) {
  useFocusEffect(useCallback(() => {
    let stop = work();
    let away = false;
    const subscription = AppState.addEventListener('change', (now) => {
      if (now === 'background') away = true;
      else if (now === 'active' && away) {
        away = false;
        stop?.();
        stop = work();
      }
    });
    return () => { subscription.remove(); stop?.(); };
  }, [work]));
}

/** 오늘(한국 날짜). 화면을 열어 둔 채 날이 바뀌어도 앱으로 돌아오면 새 날짜가 된다. */
export function useToday(): string {
  const [today, setToday] = useState(() => koreaToday());
  useOnShow(useCallback(() => { setToday(koreaToday()); }, []));
  return today;
}
