import { ImageFormat, makeImageFromView } from '@shopify/react-native-skia';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImageManipulator from 'expo-image-manipulator';
import { useCallback, useRef, type RefObject } from 'react';
import type { View } from 'react-native';

import { FRAME } from '@/lib/drawing';

// FRD: docs/specs/frd/group-drawing.md §9 이미지와 영상 만들기
// 화면 밖이 아니라 화면 뒤에 1080x1920 픽셀 크기로 판을 그려 두고 그것을 찍는다. 기기마다 화면이 달라도 결과 크기는 같다.

const LOAD_TIMEOUT_MS = 8000;
const SETTLE_MS = 300;

/**
 * 판 이미지(PNG, 1080x1920)를 만들어 file:// 주소를 돌려준다.
 * expected는 배경 이미지가 떠야 하는 칸 수이고, loaded는 지금까지 뜬 수를 읽는 함수다.
 */
export function useBoardImage(target: RefObject<View | null>, expected: number, loaded: () => number) {
  const busy = useRef<Promise<string> | null>(null);

  return useCallback((): Promise<string> => {
    if (busy.current) return busy.current;
    const run = (async () => {
      const waitStart = Date.now();
      while (loaded() < expected && Date.now() - waitStart < LOAD_TIMEOUT_MS) {
        await new Promise((r) => setTimeout(r, 80));
      }
      await new Promise((r) => setTimeout(r, SETTLE_MS));
      const image = await makeImageFromView(target as RefObject<View>);
      if (!image) throw new Error('판 이미지를 만들지 못했어요');
      const base64 = image.encodeToBase64(ImageFormat.PNG, 100);
      const raw = `${FileSystem.cacheDirectory}board-${Date.now()}.png`;
      await FileSystem.writeAsStringAsync(raw, base64, { encoding: FileSystem.EncodingType.Base64 });
      if (image.width() === FRAME.width && image.height() === FRAME.height) return raw;
      // 화면 배율이 정수가 아닌 기기에서는 크기가 조금 어긋난다. 규격(1080x1920)으로 맞춘다.
      const context = ImageManipulator.ImageManipulator.manipulate(raw);
      const resized = await (await context.resize({ width: FRAME.width, height: FRAME.height }).renderAsync())
        .saveAsync({ format: ImageManipulator.SaveFormat.PNG });
      return resized.uri;
    })();
    busy.current = run;
    const clear = () => { busy.current = null; };
    run.then(clear, clear);
    return run;
  }, [target, expected, loaded]);
}
