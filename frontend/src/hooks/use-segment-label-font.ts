import { loadData, Skia, type SkFont, type SkTypeface } from '@shopify/react-native-skia';
import { useEffect, useMemo, useState } from 'react';
import { SEGMENT_LIGHT } from '@/lib/segment-lighting';

// 구간 점등의 km 글자 글꼴(Pretendard Bold, 앱이 이미 등록해 쓰는 파일, app/_layout.tsx).
// 미리보기와 보관함 썸네일 여러 개가 같은 글꼴을 쓰므로, 1.5MB 글꼴 파일을 앱 전체에서 한 번만 읽는다.
const PRETENDARD_BOLD = require('@/assets/fonts/Pretendard-Bold.otf');

let loaded: SkTypeface | null = null;
let loading: Promise<SkTypeface | null> | null = null;
// 글꼴을 기다리는 화면들. 첫 읽기가 실패해도 나중에 다른 화면이 읽어 내면 함께 받는다.
const listeners = new Set<(face: SkTypeface) => void>();

/** 글꼴이 읽히면 알려 준다. 돌려받은 함수로 그만 받는다. */
export function onSegmentLabelTypeface(listener: (face: SkTypeface) => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** 글꼴을 한 번만 읽는다. 실패하면 다음 호출에서 다시 시도한다. */
export function loadSegmentLabelTypeface(): Promise<SkTypeface | null> {
  if (loaded) return Promise.resolve(loaded);
  if (!loading) {
    loading = loadData(PRETENDARD_BOLD, data => Skia.Typeface.MakeFreeTypeFaceFromData(data))
      .then(face => {
        loaded = face;
        if (face) listeners.forEach(listener => listener(face));
        else loading = null;
        return face;
      })
      .catch(() => {
        loading = null;
        return null;
      });
  }
  return loading;
}

/** 테스트 전용: 읽어 둔 글꼴을 비운다. */
export function resetSegmentLabelTypefaceForTest() {
  loaded = null;
  loading = null;
  listeners.clear();
}

/** enabled일 때만 글꼴을 쓴다. 읽기 전에는 null이라 글자를 그리지 않는다. */
export function useSegmentLabelFont(enabled: boolean): SkFont | null {
  const [face, setFace] = useState<SkTypeface | null>(loaded);
  useEffect(() => {
    if (!enabled || face) return;
    let alive = true;
    const unsubscribe = onSegmentLabelTypeface(next => { if (alive) setFace(next); });
    loadSegmentLabelTypeface().then(next => { if (alive && next) setFace(next); });
    return () => { alive = false; unsubscribe(); };
  }, [enabled, face]);
  return useMemo(() => (enabled && face ? Skia.Font(face, SEGMENT_LIGHT.labelBigSize) : null), [enabled, face]);
}
