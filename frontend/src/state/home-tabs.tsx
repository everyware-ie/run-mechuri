import { createContext, useContext } from 'react';

import type { ToastContent } from '@/components/toast';
import type { RunSummary } from '../../modules/run-tracking/src/RunTracking';

export type HomeRunStatus = RunSummary['status'] | null;

// A screen reports only freshly read native state. This never starts sensors.
type HomeTabsValue = {
  reportRunStatus: (status: HomeRunStatus) => void;
  /** 지울 것을 고르는 동안 하단 탭 자리를 `삭제` 줄에 내준다(합동 그리기 FRD §1). */
  setSelecting: (selecting: boolean) => void;
  /** 홈과 러너리즈 탭의 알림. 탭 바로 위에 뜬다. */
  notify: (content: Omit<ToastContent, 'key'>) => void;
};
/** 안전 영역을 뺀 하단 탭의 높이. */
export const TAB_BAR_HEIGHT = 58;
export const HomeTabsContext = createContext<HomeTabsValue>({ reportRunStatus: () => {}, setSelecting: () => {}, notify: () => {} });
export const useHomeTabs = () => useContext(HomeTabsContext);
