import { useSyncExternalStore } from 'react';

// FRD: app-update §4 띄우지 않을 때. 영상을 만드는 동안처럼 업데이트 안내를 잠시 미뤄야 하는 화면이
// 붙잡아 두면, 놓을 때까지 안내 창이 뜨지 않는다. 붙잡은 곳이 여럿이면 모두 놓아야 뜬다.

let holds = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(listener => listener());

/** 안내를 미룬다. 돌려받은 함수를 부르면 놓는다. 여러 번 불러도 한 번만 놓는다 */
export function holdUpdatePrompt(): () => void {
  holds += 1;
  emit();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    holds -= 1;
    emit();
  };
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export function useUpdatePromptHeld(): boolean {
  return useSyncExternalStore(subscribe, () => holds > 0, () => false);
}
