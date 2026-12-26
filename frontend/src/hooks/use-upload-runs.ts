import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { errorText, getBoard, isInPeriod, myCell, shapeOf, thinPoints, type BoardView, type DrawingPoint } from '@/lib/drawing';
import { loadCachedBoard } from '@/lib/drawing-cache';
import type { Period } from '@/lib/runaries';
import { mergeRunRecords, runaryRecord, runaryRecordID, runaryTrack } from '@/lib/runary-records';
import HealthKitBridge from '../../modules/health-kit-bridge/src/HealthKitBridgeModule';
import type { RunRecord } from '../../modules/health-kit-bridge/src/HealthKitBridge.types';
import { Tracking, trackingEnabled } from '../../modules/run-tracking/src/RunTracking';

// FRD: docs/specs/frd/group-drawing.md §5 칸 채우기 (기록, 올리는 경로, 올릴 기록이 없을 때), §7 다시 꾸미기

/** 올릴 수 있는 러닝 하나 */
export type UploadRun = {
  /** 기록의 id. 올려 둔 것만 남고 폰에는 없으면 'uploaded' */
  key: string;
  date: string;
  /** 초 단위 시작 시각. 올린 것과 폰의 기록이 같은 러닝인지 이것으로 본다 */
  startedAt: number;
  distanceMeters: number;
  durationSeconds: number;
  /** 이미 올린 경로. 있으면 폰에서 다시 읽지 않는다 */
  points: DrawingPoint[] | null;
};

/** 기간 안에 시작한 기록 중 경로가 있는 것. 최신순이다. */
export async function periodRuns(period: Period): Promise<RunRecord[]> {
  const own = trackingEnabled && Tracking?.editorRoutes === true
    ? (await Tracking.records()).records.filter((r) => r.status === 'completed').map(runaryRecord) : [];
  let health: RunRecord[] = [];
  try {
    if (await HealthKitBridge.requestAuthorization()) health = await HealthKitBridge.getOutdoorRuns();
  } catch { /* 건강 앱을 못 읽어도 Runary 기록은 보인다 */ }
  return mergeRunRecords(health, own).filter((r) => r.hasRoute && isInPeriod(r.date, period));
}

/** 기록의 경로를 읽어 올릴 모양으로 바꾼다. 실제 위치는 여기서 빠진다. */
export async function shapeOfRun(key: string): Promise<DrawingPoint[]> {
  const localID = runaryRecordID(key);
  const track = localID !== null ? runaryTrack(await Tracking!.detail(localID)).track : await HealthKitBridge.getRoute(key);
  return thinPoints(shapeOf(track.coordinates));
}

/** 고를 수 있는 러닝. 이미 올린 것이 폰에 없으면 맨 앞에 넣는다. */
export function uploadRuns(records: RunRecord[], board: BoardView): UploadRun[] {
  const mine = myCell(board)?.record ?? null;
  const runs = records.map((r): UploadRun => {
    const startedAt = Math.floor(Date.parse(r.date) / 1000);
    return {
      key: r.id, date: r.date, startedAt, distanceMeters: r.distanceMeters, durationSeconds: r.durationSeconds,
      points: mine?.startedAt === startedAt ? mine.points : null,
    };
  });
  if (!mine || runs.some((r) => r.startedAt === mine.startedAt)) return runs;
  return [{
    key: 'uploaded', date: new Date(mine.startedAt * 1000).toISOString(), startedAt: mine.startedAt,
    distanceMeters: mine.distanceMeters, durationSeconds: mine.durationSeconds, points: mine.points,
  }, ...runs];
}

/**
 * 다시 읽었을 때 전에 고를 수 있던 것을 빼지 않는다. 화면을 잠갔다 켜면 건강 앱을 잠깐 못 읽어서,
 * 그대로 바꾸면 꾸미던 러닝이 사라지고 적은 글까지 함께 없어진다.
 */
export function keepRuns(before: UploadRun[], fresh: UploadRun[]): UploadRun[] {
  const missing = before.filter((b) => !fresh.some((f) => f.startedAt === b.startedAt));
  return missing.length === 0 ? fresh : [...fresh, ...missing].sort((a, b) => b.startedAt - a.startedAt);
}

/** 이 러너리즈와 올릴 수 있는 러닝. 설정이나 러닝 탭에서 돌아오면 다시 읽는다. */
export function useUploadRuns(id: string) {
  const [state, setState] = useState<{ board: BoardView; runs: UploadRun[] } | null>(null);
  const [error, setError] = useState('');
  const request = useRef(0);
  const load = useCallback(async () => {
    const mine = ++request.current;
    setError('');
    try {
      const board = await loadCachedBoard(id) ?? await getBoard(id);
      const runs = uploadRuns(await periodRuns(board), board);
      if (mine === request.current) setState((now) => ({ board, runs: now?.board.id === board.id ? keepRuns(now.runs, runs) : runs }));
    } catch (e) {
      if (mine === request.current) setError(errorText(e));
    }
  }, [id]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (s) => { if (s === 'active') void load(); });
    return () => { request.current++; subscription.remove(); };
  }, [load]);
  return { board: state?.board ?? null, runs: state?.runs ?? null, error, reload: load };
}

/** 고른 러닝의 경로. 읽는 중이면 null, 읽지 못했으면 failed다. */
export function useRunShape(run: UploadRun | null) {
  const [read, setRead] = useState<{ key: string; points: DrawingPoint[] | null } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const key = run && !run.points ? run.key : null;
  useEffect(() => {
    if (!key) return;
    let alive = true;
    shapeOfRun(key).then((points) => { if (alive) setRead({ key, points: points.length > 1 ? points : null }); })
      .catch(() => { if (alive) setRead({ key, points: null }); });
    return () => { alive = false; };
  }, [key, attempt]);
  const done = read !== null && read.key === key ? read : null;
  return {
    points: run?.points ?? done?.points ?? null,
    failed: done !== null && done.points === null,
    retry: () => { setRead(null); setAttempt((n) => n + 1); },
  };
}
