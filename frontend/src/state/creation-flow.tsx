import { normalizeHandDrawing, type HandStroke } from '@/lib/hand-drawing';
import { type RouteStyle } from '@/lib/editor-style';
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';

import {
  IDENTITY_SMOOTH,
  IDENTITY_STAMP,
  IDENTITY_TRANSFORM,
  type RoutePreset,
  type RouteTransform,
  type StampConfig,
} from '@/components/route-preview';
import type { PhotoBackground } from '@/lib/background-storage';
import type { SmoothOptions } from '@/lib/route-smoothing';
import { FIRST_STAMP_LAYOUT, getPreferredStampLayout } from '@/lib/stamp-preference';
import { isSampleRun, SAMPLE_PLACE_NAME } from '@/lib/sample-run';

import type { RunRecord, Track } from '../../modules/health-kit-bridge/src/HealthKitBridge.types';

// 코어 루프 진행 중 화면 사이에서 공유하는 상태.
// PRD §6 코어 루프: [러닝 기록 선택] → [배경 선택] → [편집] → [공유]

type CreationDraft = {
  selectedRun: RunRecord | null;
  track: Track | null;
  backgroundImagePath: string | null;
  backgroundPhoto?: PhotoBackground;
  preset: RoutePreset;
  transform: RouteTransform;
  routeStyle?: RouteStyle;
  handDrawing?: HandStroke[];
  /** result-editing FRD §5 다듬기 세기 */
  smoothOptions: SmoothOptions;
  /** result-editing FRD §7 각인 */
  stampConfig: StampConfig;
  /** home-and-library FRD §2-2: 있던 결과물을 고치는 중이면 그 결과물의 id. 새로 만드는 중이면 없다 */
  sourceResultId?: string;
};

type CreationFlowContextValue = {
  draft: CreationDraft;
  setSelectedRun: (run: RunRecord, track: Track, isCurrent?: () => boolean) => Promise<void>;
  setBackground: (path: string, photo?: PhotoBackground) => void;
  setPreset: (preset: RoutePreset) => void;
  setRouteStyle: (style: RouteStyle) => void;
  setHandDrawing: (strokes: HandStroke[]) => void;
  setTransform: (transform: RouteTransform) => void;
  setSmoothOptions: (smoothOptions: SmoothOptions) => void;
  setStampConfig: (stampConfig: StampConfig) => void;
  /** result-editing FRD §4-3: 프리셋·각인은 그대로 두고 드로잉 조작값만 되돌린다. */
  resetTransform: () => void;
  /** 초안 이어서 만들기·결과물 편집 등, 여러 값을 한 번에 채워 넣을 때. 기록까지 바뀌면 고치던 결과물도 새로 정한다. */
  loadDraft: (partial: Partial<CreationDraft>) => void;
  /** 완성한 결과물. 공유 화면에서 편집으로 돌아가 다시 완성하면 하나 더 생기지 않고 이것이 바뀐다. */
  setSourceResult: (id: string) => void;
  reset: () => void;
};

const emptyDraft: CreationDraft = {
  selectedRun: null,
  track: null,
  backgroundImagePath: null,
  preset: 'default-drawing',
  transform: IDENTITY_TRANSFORM,
  smoothOptions: IDENTITY_SMOOTH,
  stampConfig: { ...IDENTITY_STAMP, layout: FIRST_STAMP_LAYOUT },
};

const CreationFlowContext = createContext<CreationFlowContextValue | null>(null);

export function CreationFlowProvider({ children }: { children: ReactNode }) {
  const [draft, setDraft] = useState<CreationDraft>(emptyDraft);

  const value = useMemo<CreationFlowContextValue>(
    () => ({
      draft,
      setSelectedRun: async (run, track, isCurrent = () => true) => {
        const layout = await getPreferredStampLayout();
        if (!isCurrent()) return;
        setDraft({ ...emptyDraft, selectedRun: run, track, stampConfig: { ...IDENTITY_STAMP, layout,
          placeName: isSampleRun(run) ? SAMPLE_PLACE_NAME : '' } });
      },
      setBackground: (path, photo) => setDraft((prev) => ({ ...prev, backgroundImagePath: path, backgroundPhoto: photo })),
      setPreset: (preset) => setDraft((prev) => ({ ...prev, preset })),
      setHandDrawing: (handDrawing) => setDraft(prev => ({ ...prev, handDrawing: normalizeHandDrawing(handDrawing) })),
      setRouteStyle: (routeStyle) => setDraft((prev) => ({ ...prev, routeStyle })),
      setTransform: (transform) => setDraft((prev) => ({ ...prev, transform })),
      setSmoothOptions: (smoothOptions) => setDraft((prev) => ({ ...prev, smoothOptions })),
      setStampConfig: (stampConfig) => setDraft((prev) => ({ ...prev, stampConfig })),
      resetTransform: () => setDraft((prev) => ({ ...prev, transform: IDENTITY_TRANSFORM })),
      loadDraft: (partial) => setDraft((prev) => ({ ...prev, routeStyle: undefined, handDrawing: undefined,
        ...(partial.selectedRun ? { sourceResultId: undefined } : {}), ...partial })),
      setSourceResult: (sourceResultId) => setDraft((prev) => ({ ...prev, sourceResultId })),
      reset: () => setDraft(emptyDraft),
    }),
    [draft]
  );

  return <CreationFlowContext.Provider value={value}>{children}</CreationFlowContext.Provider>;
}

export function useCreationFlow() {
  const context = useContext(CreationFlowContext);
  if (!context) {
    throw new Error('useCreationFlow는 CreationFlowProvider 안에서만 쓸 수 있습니다');
  }
  return context;
}
