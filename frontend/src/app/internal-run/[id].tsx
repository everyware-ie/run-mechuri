import { Redirect, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { goBackOrHome } from '@/lib/navigation';
import * as Device from 'expo-device';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, ScrollView, Text, TextInput, View } from 'react-native';
import { RunDisclosure, RunStatus, runUI } from '@/components/run-tracking-ui';
import { SafeAreaView } from 'react-native-safe-area-context';
import { RunDistanceSummary } from '@/components/run-measurement';
import { useCreationFlow } from '@/state/creation-flow';
import { runaryTrack } from '@/lib/runary-records';
import { RunMap } from '@/components/run-map';
import { RunUploads } from '@/components/run-uploads';
import { ScreenHeader } from '@/components/screen-header';
import { Card, ThemedButton } from '@/components/ui';
import { Colors } from '@/constants/theme';
import { diagnosticSummary, runNumber, runStatus, runTime } from '@/lib/tracking-display';
import { Tracking, trackingEnabled, trackingDiagnosticsEnabled, type RunPoint, type RunSummary } from '../../../modules/run-tracking/src/RunTracking';
import { trackingStyles as styles } from '@/components/internal-run-styles';

export default function RunDetail() {
  const { setSelectedRun } = useCreationFlow();
  const focused = useRef(true);
  const selectionEpoch = useRef(0);
  const { id } = useLocalSearchParams<{ id: string }>();
  const [data, setData] = useState<{ summary: RunSummary; points: RunPoint[]; heartChart?: { time: number; bpm: number }[]; healthExport?: { status: string } } | null>(null);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [heartError, setHeartError] = useState('');
  const [busy, setBusy] = useState(false);
  const [memoOpen, setMemoOpen] = useState(false);
  const [diagnosticOpen, setDiagnosticOpen] = useState(false);
  const [mapVisible, setMapVisible] = useState(false);
  const actionPending = useRef(false);
  const reload = useRef<(() => Promise<void>) | null>(null);
  useFocusEffect(useCallback(() => {
    if (!trackingEnabled || !id) return;
    setMapVisible(true); focused.current = true; selectionEpoch.current++;
    setData(null); setFeedback(''); setHeartError(''); setMemoOpen(false); setDiagnosticOpen(false);
    let alive = true, request = 0, feedbackLoaded = false;
    const load = async () => {
      const current = ++request;
      setError('');
      try {
        const detail = await Tracking!.detail(id);
        if (!alive || current !== request || AppState.currentState !== 'active') return;
        if (detail.summary.id !== id) throw new Error('다른 기록이 반환됐어요.');
        setData(detail);
        if (!feedbackLoaded) { setFeedback(detail.summary.feedback ?? ''); feedbackLoaded = true; }
        if (detail.summary.heartSource === 'health' && Tracking!.refreshHealthHeart) {
          try {
            await Tracking!.refreshHealthHeart(id);
            if (!alive || current !== request || AppState.currentState !== 'active') return;
            const updated = await Tracking!.detail(id);
            if (!alive || current !== request || AppState.currentState !== 'active') return;
            if (updated.summary.id !== id) throw new Error('다른 기록이 반환됐어요.');
            setData(updated); setHeartError('');
          } catch {
            if (alive && current === request) setHeartError('심박을 불러오지 못했어요. 기존 기록은 보존했습니다. 건강 앱 권한을 확인한 뒤 다시 시도해 주세요.');
          }
        }
      } catch {
        if (alive && current === request) setError('기록을 불러오지 못했어요. 원본은 보존되어 있으니 다시 시도해 주세요.');
      }
    };
    reload.current = load;
    void load();
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') void load(); else request++; });
    return () => { focused.current = false; selectionEpoch.current++; alive = false; request++; reload.current = null; subscription.remove(); setMapVisible(false); };
  }, [id]));
  const exportPending = data?.healthExport?.status === 'pending';
  useEffect(() => {
    if (!exportPending || !id || !trackingEnabled) return;
    let active = true, loading = false;
    const timer = setInterval(async () => {
      if (loading || AppState.currentState !== 'active') return;
      loading = true;
      try {
        const updated = await Tracking!.detail(id);
        if (active && updated.summary.id === id) setData(updated);
      } catch { /* Keep the saved local record visible during a transient read failure. */ }
      finally { loading = false; }
    }, 1500);
    return () => { active = false; clearInterval(timer); };
  }, [exportPending, id]);
  if (!trackingEnabled) return <Redirect href="/" />;
  const act = async (work: () => Promise<unknown>) => {
    if (actionPending.current) return; actionPending.current = true; setBusy(true); setError('');
    try { await work(); } catch (e) { setError(e instanceof Error ? e.message : '다시 시도해 주세요.'); } finally { actionPending.current = false; setBusy(false); }
  };
  const run = data?.summary.id === id ? data.summary : null;
  const version = `${Tracking!.appVersion} (${Tracking!.buildVersion})`;
  const device = `${Device.modelName ?? '?'} / ${Device.osName ?? ''} ${Device.osVersion ?? ''}`;
  return <SafeAreaView style={styles.safe}><ScreenHeader title="러닝 기록" />
    <ScrollView contentContainerStyle={runUI.body} keyboardShouldPersistTaps="handled">
      {error ? <View style={runUI.error}><Text style={styles.notice}>{error}</Text></View> : null}
      {!run ? (error ? <ThemedButton title="기록 다시 불러오기" variant="outline" onPress={() => void reload.current?.()} /> : <Text style={styles.subtitle}>기록을 불러오는 중이에요.</Text>) : null}
      {run ? <>
        <View style={runUI.center}>
          <Text style={runUI.eyebrow}>MY RUN</Text>
          <Text style={runUI.headline}>{run.status === 'completed' ? '오늘도 달렸어요.' : '이어서 달릴 수 있어요.'}</Text>
          <Text style={styles.subtitle}>{new Date(run.started * 1000).toLocaleString('ko-KR')}</Text>
          <RunStatus label={run.status === 'completed' ? '기록 저장 완료' : runStatus[run.status]} />
        </View>
        <RunMap key={run.id} points={data?.points ?? []} overview visible={mapVisible} height={230} />
        <RunDistanceSummary run={run} completed />
        {run.status === 'completed' && run.hasDrawableRoute ? <RunUploads recordID={run.id} startedAt={run.started} /> : null}
        {data?.heartChart?.length ? <View style={{ gap: 12 }}>
          <View style={styles.row}><Text style={styles.text}>심박</Text><Text style={styles.subtitle}>구간 평균 · 최대 {runNumber(run.maxHeartRate)} bpm</Text></View>
          <View accessibilityLabel="저장된 심박 추이" style={{ height: 76, position: 'relative', marginHorizontal: 4 }}>
            {data.heartChart.map(point => <View key={point.time} style={{ position: 'absolute', bottom: 0, left: `${Math.min(99, Math.max(0, (point.time - run.started) / Math.max(run.elapsed, 1) * 100))}%`, height: Math.max(4, Math.min(72, point.bpm / Math.max(run.maxHeartRate ?? point.bpm, 1) * 72)), width: 4, borderRadius: 2, backgroundColor: Colors.accent }} />)}
          </View><View style={styles.row}><Text style={styles.subtitle}>0:00</Text><Text style={styles.subtitle}>{runTime(run.elapsed)}</Text></View>
        </View> : null}
        {run.incomplete ? <View style={runUI.error}><Text style={styles.notice}>경로 일부가 누락됐을 수 있어요. 없는 구간은 연결하지 않았습니다.</Text></View> : null}
        <View style={runUI.support}>
          <View style={runUI.supportItem}><Text style={runUI.label}>걸음</Text><Text style={runUI.supportValue}>{run.lastMotion != null || run.steps > 0 ? run.steps : '-'}</Text></View>
          <View style={runUI.supportItem}><Text style={runUI.label}>평균 케이던스</Text><Text style={runUI.supportValue}>{runNumber(run.averageCadence)} spm</Text></View>
          <View style={runUI.supportItem}><Text style={runUI.label}>최대 심박</Text><Text style={runUI.supportValue}>{runNumber(run.maxHeartRate)} bpm</Text></View>
        </View>
        <Text style={runUI.footnote}>심박·동작 통계는 실제 수집된 자료만 반영해요.</Text>
        {run.heartSource === 'health' ? <>
          <Text style={styles.subtitle}>건강 앱에서 불러온 심박이에요. 다른 운동 앱의 동기화가 늦으면 나중에 다시 불러와 주세요.</Text>
          {heartError ? <Text style={styles.notice}>{heartError}</Text> : null}
          <ThemedButton title="심박 다시 불러오기" variant="outline" disabled={busy} onPress={() => void act(async () => { await reload.current?.(); })} />
        </> : null}
        {run.status === 'completed' && data?.healthExport && data.healthExport.status !== 'off' ? <>
          <Text style={styles.subtitle}>{data.healthExport.status === 'saved' ? '건강 앱에 저장됨' : data.healthExport.status === 'pending' ? '건강 앱 저장 대기' : '건강 저장을 완료하지 못했어요. 운동 또는 부가 데이터가 남아 있을 수 있어요. 권한과 동기화 상태를 확인해 주세요.'}</Text>
          {data.healthExport.status !== 'saved' && Tracking!.exportHealth ? <ThemedButton title="건강 저장 다시 시도" variant="outline" disabled={busy} onPress={() => void act(async () => { await Tracking!.exportHealth!(id); await reload.current?.(); })} /> : null}
        </> : null}
        <RunDisclosure label={feedback ? '러닝 메모' : '러닝 메모 남기기'} open={memoOpen} onPress={() => setMemoOpen(value => !value)}>
          <Text style={styles.subtitle}>느낀 점이나 비교 앱의 거리·시간을 남겨 주세요. 선택 사항이에요.</Text>
          <TextInput style={[styles.text, { backgroundColor: Colors.bgCard, padding: 16, minHeight: 96, borderRadius: 16 }]} accessibilityLabel="러닝 메모" placeholder="오늘의 러닝은 어땠나요?" placeholderTextColor={Colors.textMuted} multiline maxLength={500} value={feedback} onChangeText={setFeedback} />
          <ThemedButton title="메모 저장" variant="outline" disabled={busy || run.status !== 'completed'} onPress={() => void act(async () => { await Tracking!.feedback(id, feedback); setData(await Tracking!.detail(id)); })} />
        </RunDisclosure>
        {trackingDiagnosticsEnabled ? <RunDisclosure label="팀 테스트 진단" open={diagnosticOpen} onPress={() => setDiagnosticOpen(value => !value)}>
          <Text style={styles.subtitle}>측정 상태를 팀과 확인할 때 사용해요. 원본 좌표와 개별 심박은 복사하지 않습니다.</Text>
          <ThemedButton title="진단 요약 복사" variant="outline" disabled={busy} onPress={() => void act(async () => { const latest = await Tracking!.detail(id); await Tracking!.copySummary(diagnosticSummary(latest.summary, version, device)); Alert.alert('복사했어요', '팀에 공유할 진단 요약을 복사했습니다.'); })} />
          <Card><Text selectable style={styles.subtitle}>{diagnosticSummary(run, version, device)}</Text></Card>
          <Text style={styles.subtitle}>마지막 저장: {run.lastSaved ? new Date(run.lastSaved * 1000).toLocaleString('ko-KR') : '없음'} · 구간 {run.segments}</Text>
        </RunDisclosure> : null}
        <ThemedButton title="기록 삭제" variant="outline" disabled={busy || run.status !== 'completed'} onPress={() => Alert.alert('기록을 삭제할까요?', '이 기기에 보관한 측정 기록을 삭제해요.\n건강 앱에 저장한 운동은 남아요.', [{ text: '취소', style: 'cancel' }, { text: '삭제', style: 'destructive', onPress: () => void act(async () => { await Tracking!.deleteRecord(id); goBackOrHome(); }) }])} />
      </> : null}
    </ScrollView>
    {run?.status === 'completed' ? <View style={runUI.footer}>
      <ThemedButton title={busy ? '경로를 준비하고 있어요' : '이 기록으로 영상 만들기'} disabled={busy || !run.hasDrawableRoute || !Tracking!.editorRoutes} onPress={() => void act(async () => {
        const epoch = selectionEpoch.current;
        const isCurrent = () => focused.current && epoch === selectionEpoch.current;
        const detail = await Tracking!.detail(id);
        if (!isCurrent() || detail.summary.id !== id) return;
        const selected = runaryTrack(detail);
        await setSelectedRun(selected.run, selected.track, isCurrent);
        if (isCurrent()) router.push('/background-selection');
      })} />
      {!run.hasDrawableRoute ? <Text style={runUI.footnote}>영상으로 만들 수 있는 경로가 없어요.</Text> : null}
    </View> : null}
  </SafeAreaView>;
}
