import { Image } from 'expo-image';
import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { DRAWING_BACKGROUNDS } from '@/constants/drawing-backgrounds';
import { FRAME, defaultBackgroundIndex, visibleRegion } from '@/lib/drawing';

// FRD: docs/specs/frd/group-drawing.md §6 칸보다 큰 사진의 보일 부분

export type CellPhoto = { uri: string; headers?: Record<string, string> };
type Size = { width: number; height: number };

/** 칸의 배경. 사진은 9:16 틀을 덮게 맞춘 뒤 칸 크기만큼의 창만 보인다. */
export function CellBackground({ background, photo, crop, rect, width, onLoad, onPhotoSize }: {
  background: string | null;
  photo: CellPhoto | null;
  crop: { x: number; y: number };
  /** 1080×1920 틀에서 이 칸의 자리 */
  rect: { x: number; y: number; width: number; height: number };
  /** 화면에 그릴 칸 너비 */
  width: number;
  onLoad?: () => void;
  onPhotoSize?: (size: Size) => void;
}) {
  const [size, setSize] = useState<(Size & { uri: string }) | null>(null);
  const index = defaultBackgroundIndex(background);
  if (index >= 0) return <Image source={DRAWING_BACKGROUNDS[index].image} style={styles.fill} contentFit="cover" onLoad={onLoad} />;
  if (!photo) return null;
  const known = size?.uri === photo.uri ? size : null;
  // 내 러닝과 친구 러닝은 9:16보다 길 수 있다. 그때는 그 높이까지 사진이 덮이게 한다
  const frame = { width: FRAME.width, height: Math.max(FRAME.height, rect.height) };
  const region = known && visibleRegion(known, rect, crop.x, crop.y, frame);
  const scale = known ? Math.max(frame.width / known.width, frame.height / known.height) * width / rect.width : 1;
  return (
    <Image source={photo} contentFit={region ? 'fill' : 'cover'}
      onLoad={(e) => {
        const next = { width: e.source.width, height: e.source.height };
        setSize({ ...next, uri: photo.uri });
        onPhotoSize?.(next);
        onLoad?.();
      }}
      style={region && known
        ? { position: 'absolute', left: -region.x * scale, top: -region.y * scale, width: known.width * scale, height: known.height * scale }
        : styles.fill} />
  );
}

const styles = StyleSheet.create({ fill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 } });
