import { useCallback, useEffect, useRef } from 'react';

import RouteRenderer from '../../modules/route-renderer/src/RouteRendererModule';

export type ExportFormat = 'video' | 'photo';

type Extract = (videoPath: string) => Promise<string>;
const nativeExtract: Extract = path => RouteRenderer.extractLastFrame(path);

// FRD: export-and-share §1-1 영상과 사진
// 사진은 저장된 영상의 마지막 장면(완성 장면)이다. 같은 영상이면 화면에서 한 번만 꺼내고,
// 실패하면 다음 요청에서 다시 꺼낸다.
export function useStillImage(videoPath: string | null | undefined, extract: Extract = nativeExtract) {
  const cache = useRef<{ path: string; promise: Promise<string> } | null>(null);
  useEffect(() => { cache.current = null; }, [videoPath]);

  return useCallback((): Promise<string> => {
    if (!videoPath) return Promise.reject(new Error('결과물 영상이 없습니다'));
    if (cache.current?.path !== videoPath) {
      const promise = extract(videoPath);
      cache.current = { path: videoPath, promise };
      promise.catch(() => {
        if (cache.current?.promise === promise) cache.current = null;
      });
    }
    return cache.current.promise;
  }, [videoPath, extract]);
}
