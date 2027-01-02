import { normalizeHandDrawing, type HandStroke } from '@/lib/hand-drawing';
import { normalizeRouteStyle, type RouteStyle } from '@/lib/editor-style';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';

import {
  IDENTITY_SMOOTH,
  IDENTITY_STAMP,
  type RoutePreset,
  type RouteTransform,
  type StampConfig,
} from '@/components/route-preview';
import { resolveBackgroundPath, resolvePhotoBackground, type PhotoBackground } from './background-storage';
import type { SmoothOptions } from '@/lib/route-smoothing';
import { stillImagePathFor } from '@/lib/still-image-path';

import type { RunRecord, Track } from '../../modules/health-kit-bridge/src/HealthKitBridge.types';

// FRD: docs/specs/frd/home-and-library.md §2
//
// §2-3: 트랙 좌표·배경 참조·편집값을 전부 앱이 들고 있는다 — 원본 HealthKit 기록이
// 지워져도 "다시 편집"·"같은 기록으로 새로 만들기"가 되게 하려면 이게 다 있어야 한다.

export type SavedResult = {
  id: string;
  /** §2-2 "같은 기록으로 새로 만들기"용. HealthKit 워크아웃 id. */
  run: RunRecord;
  /** 러닝을 한 날 (§2-1: 만든 날이 아니다) — run.date와 같지만 정렬용으로 따로 둔다 */
  runDate: string;
  distanceMeters: number;
  track: Track;
  preset: RoutePreset;
  transform: RouteTransform;
  routeStyle?: RouteStyle;
  handDrawing?: HandStroke[];
  /** result-editing FRD §5. v2 저장분엔 없을 수 있어 listResults에서 기본값을 채운다. */
  smoothOptions: SmoothOptions;
  /** result-editing FRD §7. 마찬가지로 없을 수 있어 기본값을 채운다. */
  stampConfig: StampConfig;
  /** 배경은 참조가 약하다(§2-3) — 파일이 사라지면 화면에서 기본 이미지로 되돌린다 */
  backgroundImagePath: string;
  backgroundPhoto?: PhotoBackground;
  outputPath: string;
  createdAt: string;
};

const STORAGE_KEY = 'mechuri.results.v2';

// 새 영상 보관 경로만 다시 연결한다. 이전 샘플·Runary 출처 ID의 콜론도 허용한다. 외부 파일과 옛 임시 경로는 그대로 둔다.
function resolveOutputPath(path: string): string {
  const match = /^file:\/\/.*\/Documents\/clips\/(mechuri-[A-Za-z0-9_:-]+\.mp4)$/.exec(path);
  return match && FileSystem.documentDirectory ? `${FileSystem.documentDirectory}clips/${match[1]}` : path;
}
function ownsOutputPath(path: string): boolean {
  return !!FileSystem.documentDirectory && path.startsWith(`${FileSystem.documentDirectory}clips/`)
    && /^mechuri-[A-Za-z0-9_:-]+\.mp4$/.test(path.slice(`${FileSystem.documentDirectory}clips/`.length));
}

// 목록 읽기부터 쓰기 완료까지 순서를 보장해 서로의 변경을 덮어쓰지 않게 한다.
let storageTail: Promise<void> = Promise.resolve();
function inStorageOrder<T>(operation: () => Promise<T>): Promise<T> {
  const result = storageTail.then(operation);
  storageTail = result.then(() => undefined, () => undefined);
  return result;
}

// 대기열 내부에서 부르는 읽기. 공개 listResults를 다시 호출하면 자기 완료를 기다리게 된다.
async function readResults(): Promise<SavedResult[]> {
  const raw = await AsyncStorage.getItem(STORAGE_KEY);
  if (!raw) return [];
  const results: SavedResult[] = JSON.parse(raw);
  const withDefaults = results.map((r) => ({
    ...r,
    outputPath: resolveOutputPath(r.outputPath),
    routeStyle: normalizeRouteStyle(r.routeStyle),
    handDrawing: normalizeHandDrawing(r.handDrawing),
    backgroundImagePath: resolveBackgroundPath(r.backgroundImagePath),
    backgroundPhoto: resolvePhotoBackground(r.backgroundPhoto),
    smoothOptions: r.smoothOptions ?? IDENTITY_SMOOTH,
    stampConfig: r.stampConfig ?? IDENTITY_STAMP,
  }));
  // §2-1: 정렬은 최신순, 러닝한 날 기준. 같은 기록으로 여러 결과물을 만들면(§2-2
  // "같은 기록으로 새로 만들기") runDate가 완전히 같아지는데, 그 동률은 FRD가
  // 정해두지 않은 부분이라 만든 시각(createdAt)이 최근인 것을 위로 둔다 — "러닝한
  // 날 기준 최신순"이라는 1차 기준 자체는 그대로다.
  return withDefaults.sort((a, b) => {
    if (a.runDate !== b.runDate) return a.runDate < b.runDate ? 1 : -1;
    return a.createdAt < b.createdAt ? 1 : -1;
  });
}

export async function listResults(): Promise<SavedResult[]> {
  return inStorageOrder(readResults);
}

/** 두 목록이 같은지. 고쳐서 바꾸면 영상 파일이 달라지므로 내용까지 견주지 않는다. */
export function sameResults(a: SavedResult[], b: SavedResult[]): boolean {
  return a.length === b.length && a.every((r, i) => r.id === b[i].id && r.outputPath === b[i].outputPath);
}

export async function addResult(result: SavedResult): Promise<void> {
  // 대기 중 호출자가 객체를 변경해도 요청한 시점의 편집값을 보관한다.
  const serialized = JSON.stringify(result);
  await inStorageOrder(async () => {
    const existing = await readResults();
    const updated = [JSON.parse(serialized) as SavedResult, ...existing];
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  });
}

/** 목록에서 빠진 영상 파일을 지운다. 목록을 저장한 뒤에만 부르고, 다른 결과물이 참조하는 파일은 남긴다. */
async function removeFiles(paths: Iterable<string>, kept: SavedResult[]) {
  for (const path of new Set(paths)) {
    if (kept.some(r => r.outputPath === path)) continue;
    if (ownsOutputPath(path)) {
      await FileSystem.deleteAsync(path, { idempotent: true })
        .catch(() => console.warn('Removed result video cleanup failed'));
    }
    // 사진으로 저장할 때 꺼낸 완성 장면(러닝 데이터가 들어 있다)도 같이 지운다(export-and-share §1-1).
    const still = stillImagePathFor(path, FileSystem.cacheDirectory);
    if (still) {
      await FileSystem.deleteAsync(still, { idempotent: true })
        .catch(() => console.warn('Removed result still image cleanup failed'));
    }
  }
}

/**
 * §2-2: 고쳐서 완성한 것을 원래 결과물(id) 자리에 넣고 전의 영상 파일을 지운다. id와 만든 시각은 그대로라 목록의 자리가 바뀌지 않는다.
 * 원래 것을 그사이 지웠으면 새 결과물로 남기고 false를 돌려준다.
 */
export async function replaceResult(id: string, result: SavedResult): Promise<boolean> {
  const serialized = JSON.stringify(result);
  return inStorageOrder(async () => {
    const existing = await readResults();
    const next = JSON.parse(serialized) as SavedResult;
    const source = existing.find((r) => r.id === id);
    const updated = source
      ? existing.map((r) => (r === source ? { ...next, id: source.id, createdAt: source.createdAt } : r))
      : [next, ...existing];
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    if (source) await removeFiles([source.outputPath], updated);
    return !!source;
  });
}

export async function deleteResult(id: string): Promise<void> {
  await inStorageOrder(async () => {
    const existing = await readResults();
    const updated = existing.filter((r) => r.id !== id);
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    await removeFiles(existing.filter(r => r.id === id).map(r => r.outputPath), updated);
  });
}

export async function getResult(id: string): Promise<SavedResult | null> {
  const existing = await listResults();
  return existing.find((r) => r.id === id) ?? null;
}
