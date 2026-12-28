// FRD: docs/specs/frd/run-record-selection.md

/** §2-3 목록 항목. 모든 출처(건강 앱과 Runary)가 줄 수 있는 것으로 한정한다. */
export type RunRecord = {
  id: string;
  runaryRunID?: string;
  source?: 'healthkit' | 'runary';
  /** 러닝한 날 (ISO 8601). 만든 날이 아니다. */
  date: string;
  distanceMeters: number;
  durationSeconds: number;
  averagePaceSecPerKm: number | null;
  /** §2-3: 데이터가 있을 때만. 없으면 undefined — 빈 자리를 남기지 않는다. */
  averageHeartRate?: number;
  activeCalories?: number;
  averageCadence?: number;
  elevationAscendedMeters?: number;
  /** §2-2: 워크아웃은 있어도 좌표가 없을 수 있다. false면 목록에서 제외하고 건수를 알린다. */
  hasRoute: boolean;
};

export type Coordinate = {
  latitude: number;
  longitude: number;
  timestamp: string;
  segment?: number;
};

/** §5: 고른 기록의 트랙. 앱이 복사해 보관한다. */
export type Track = {
  /** 선택한 운동에서만 추가 조회하는 볼트 지표. */
  metrics?: Pick<RunRecord, 'activeCalories' | 'averageCadence' | 'elevationAscendedMeters'>;
  coordinates: Coordinate[];
};

/** 리캡 FRD §1: 그해의 모든 달리기. 실내·실외, 경로 유무와 무관하다. */
export type RecapRun = {
  id: string;
  /** 시작 시각 (ISO 8601). 이 날짜로 귀속한다. */
  date: string;
  /** §2: 없으면 null. 거리 합계에서만 뺀다. */
  distanceMeters: number | null;
  durationSeconds: number;
  isIndoor: boolean;
  /** FRD §1: 저장한 앱의 번들 ID와 이름. 62번 빌드에는 없다 */
  sourceId?: string;
  sourceName?: string;
};
