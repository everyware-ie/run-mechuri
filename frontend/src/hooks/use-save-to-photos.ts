import { useCallback, useEffect, useRef, useState } from 'react';

import type { ExportFormat } from './use-still-image';

type PhotoLibrary = {
  requestPermissionsAsync: (writeOnly: boolean) => Promise<{ status: string }>;
  saveToLibraryAsync: (path: string) => Promise<void>;
};

/** 저장한 뒤 알림(FRD export-and-share §4-4)에 넘길 결과. key는 같은 결과가 이어져도 알림을 다시 띄우려고 둔다. */
export type SaveNotice = {
  key: number;
  kind: 'saved' | 'denied' | 'failed';
  format: ExportFormat;
  /** 알림 왼쪽 썸네일. 완성 장면 사진의 file:// 주소. 꺼내지 못했으면 없다. */
  thumbnail?: string;
};

// 웹에서 화면만 열 때는 네이티브 모듈을 로드하지 않는다.
export async function loadPhotoLibrary(): Promise<PhotoLibrary> {
  const { requestPermissionsAsync } = await import('expo-media-library');
  // SDK 57의 실제 파일 저장 함수는 legacy 진입점을 사용한다.
  const { saveToLibraryAsync } = await import('expo-media-library/legacy');
  return { requestPermissionsAsync, saveToLibraryAsync };
}

// 영상 저장 뒤 썸네일을 기다리는 최대 시간. 넘으면 썸네일 없이 알린다.
export const THUMBNAIL_WAIT_MS = 800;

export function within<T>(promise: Promise<T> | undefined, ms: number): Promise<T | undefined> {
  if (!promise) return Promise.resolve(undefined);
  return new Promise(resolve => {
    const timer = setTimeout(() => resolve(undefined), ms);
    promise.then(
      value => { clearTimeout(timer); resolve(value); },
      () => { clearTimeout(timer); resolve(undefined); },
    );
  });
}

// FRD: export-and-share §4 기기에 저장, §4-4 저장한 뒤 알림, common-rules §3 실패
// 사진(format 'photo')은 stillImage가 꺼내 준 완성 장면 사진을 저장한다.
export function useSaveToPhotos(
  outputPath: string | null | undefined,
  loadLibrary = loadPhotoLibrary,
  stillImage?: () => Promise<string>,
) {
  const pendingRef = useRef(false);
  const mountedRef = useRef(true);
  const keyRef = useRef(0);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<SaveNotice | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const show = useCallback((next: Omit<SaveNotice, 'key'>) => {
    if (!mountedRef.current) return;
    keyRef.current += 1;
    setNotice({ ...next, key: keyRef.current });
  }, []);

  /** key를 주면 그 알림일 때만 지운다. 닫히던 알림이 새 알림을 지우지 않게 한다. */
  const dismissNotice = useCallback((key?: number) => {
    setNotice(current => (key === undefined || current?.key === key ? null : current));
  }, []);

  const saveToPhotos = useCallback(async (format: ExportFormat = 'video') => {
    if (!outputPath || pendingRef.current || !mountedRef.current) return;
    // React가 버튼을 갱신하기 전 연속 탭도 막는다.
    pendingRef.current = true;
    setSaving(true);
    setNotice(null);
    try {
      const { requestPermissionsAsync, saveToLibraryAsync } = await loadLibrary();
      const { status } = await requestPermissionsAsync(true);
      if (status !== 'granted') {
        show({ kind: 'denied', format });
        return;
      }
      if (format === 'photo' && !stillImage) throw new Error('완성 장면 사진을 만들 수 없습니다');
      const target = format === 'photo' && stillImage ? await stillImage() : outputPath;
      await saveToLibraryAsync(target);
      // 영상을 저장했을 때도 알림에 완성 장면을 보여 준다. 썸네일을 못 만들어도 저장은 성공이다.
      const thumbnail = format === 'photo' ? target : await within(stillImage?.(), THUMBNAIL_WAIT_MS);
      show({ kind: 'saved', format, thumbnail });
    } catch (error) {
      console.warn('Photo library save failed', error);
      show({ kind: 'failed', format });
    } finally {
      pendingRef.current = false;
      if (mountedRef.current) setSaving(false);
    }
  }, [outputPath, loadLibrary, stillImage, show]);

  return { saving, notice, dismissNotice, saveToPhotos };
}
