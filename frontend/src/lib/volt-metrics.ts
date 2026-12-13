import type { RunRecord } from '../../modules/health-kit-bridge/src/HealthKitBridge.types';
import { formatDuration, formatPace } from './stamp-format';

export const VOLT_METRICS = [
  { id: 'pace', label: '평균 페이스' }, { id: 'time', label: '러닝 시간' },
  { id: 'heartRate', label: '평균 심박수' }, { id: 'calories', label: '칼로리' },
  { id: 'cadence', label: '케이던스' }, { id: 'elevation', label: '상승 고도' },
] as const;
export type VoltMetric = typeof VOLT_METRICS[number]['id'];
export function voltMetricValue(run: RunRecord, key: VoltMetric): string {
  const number = (value: number | null | undefined, unit: string) =>
    value != null && Number.isFinite(value) && value >= 0 ? `${Math.round(value)}${unit}` : '—';
  switch (key) {
    case 'pace': return run.averagePaceSecPerKm != null && Number.isFinite(run.averagePaceSecPerKm) && run.averagePaceSecPerKm > 0 ? formatPace(run.averagePaceSecPerKm) : '—';
    case 'time': return Number.isFinite(run.durationSeconds) && run.durationSeconds >= 0 ? formatDuration(run.durationSeconds) : '—';
    case 'heartRate': return number(run.averageHeartRate, 'bpm');
    case 'calories': return number(run.activeCalories, 'kcal');
    case 'cadence': return number(run.averageCadence, 'spm');
    case 'elevation': return number(run.elevationAscendedMeters, 'm');
  }
}
