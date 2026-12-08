import { Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Alert, AppState, LayoutAnimation, Pressable, ScrollView, Switch, Text, View, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { SymbolView } from 'expo-symbols';
import { RunDistanceSummary, RunSheet, measureUI } from '@/components/run-measurement';
import { RecordPeriodSheet, RunConnectionCard, RunRecordTabs, RunRecordsSection, type ConnectionItem, type RunTab } from '@/components/run-records';
import { groupByMonth, type RecordPeriod } from '@/lib/run-records';
import { RunMap } from '@/components/run-map';
import { emptyRunMap, mergeMapPage } from '@/lib/tracking-map';
import { Colors } from '@/constants/theme';
import { RunAction, RunStatus, runUI } from '@/components/run-tracking-ui';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenHeader } from '@/components/screen-header';
import { Card, ThemedButton } from '@/components/ui';
import { trackingStyles as styles } from '@/components/internal-run-styles';
import { heartImportNotice, runNumber, runPace, runStatus, runTime } from '@/lib/tracking-display';
import { isLoggedIn } from '@/lib/account';
import { useHomeTabs } from '@/state/home-tabs';
import { Tracking, trackingEnabled, type RunSummary, type TrackingState } from '../../../modules/run-tracking/src/RunTracking';

export default function InternalRunScreen() {
  const { reportRunStatus } = useHomeTabs();
  const { height } = useWindowDimensions();
  const [connectionsOpen, setConnectionsOpen] = useState(false);
  const [finishRunID, setFinishRunID] = useState<string | null>(null);
  const [state, setState] = useState<TrackingState | null>(null);
  const [records, setRecords] = useState<RunSummary[]>([]);
  const [damaged, setDamaged] = useState<string[]>([]);
  // FRD: internal-run-tracking §1-3 러닝 탭의 측정과 기록. 준비 화면 아래에 기록이 이어지고,
  // 위에 붙은 탭은 스크롤 위치를 따라 바뀌며 누르면 그 위치로 이동한다.
  const scrollRef = useRef<ScrollView>(null);
  const recordsY = useRef(0);
  const tabHeight = useRef(0);
  const tabRef = useRef<RunTab>('measure');
  const scrollY = useRef(0);
  // 탭을 눌러 옮겨 가는 동안에는 스크롤 위치로 탭을 다시 정하지 않는다. 손으로 끌거나 시간이 지나면 푼다.
  const jumpTarget = useRef<{ y: number; until: number } | null>(null);
  // 이어 붙인 달이 그려져 내용 높이가 바뀔 때까지 다음 불러오기를 막는다.
  const loadingMore = useRef(false);
  const hadRun = useRef(false);
  const [tab, setTab] = useState<RunTab>('measure');
  const [viewport, setViewport] = useState(0);
  const [recordPeriod, setRecordPeriod] = useState<RecordPeriod>({ kind: 'all' });
  const [monthLimit, setMonthLimit] = useState(3);
  const [periodOpen, setPeriodOpen] = useState(false);
  const [periodSheet, setPeriodSheet] = useState(0);
  const [busy, setBusy] = useState(false);
  const actionPending = useRef(false);
  const [error, setError] = useState('');
  const [pollError, setPollError] = useState('');
  const [mapVisible, setMapVisible] = useState(false);
  const [mapData, setMapData] = useState(emptyRunMap);
  const mapCacheRef = useRef(emptyRunMap);
  const [clock, setClock] = useState(0);
  const applySnapshot = useCallback((snapshot: TrackingState) => {
    // 러닝을 시작하거나 끝내면 화면 내용이 통째로 바뀐다. 기록을 보다가 시작했어도 맨 위, 측정 탭에서 다시 본다.
    const hasRun = !!snapshot.summary;
    if (hasRun !== hadRun.current) {
      hadRun.current = hasRun; jumpTarget.current = null; tabRef.current = 'measure'; setTab('measure');
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    }
    setState(snapshot); reportRunStatus(snapshot.summary?.status ?? null); setClock(Date.now() / 1000);
  }, [reportRunStatus]);
  const refresh = useCallback(async () => {
    if (!trackingEnabled) return;
    const [snapshot, history] = await Promise.all([Tracking!.state(), Tracking!.records()]);
    applySnapshot(snapshot); setRecords(history.records); setDamaged(history.damaged);
  }, [applySnapshot]);
  useFocusEffect(useCallback(() => {
    if (!trackingEnabled) return;
    setMapVisible(true);
    let mapCache = mapCacheRef.current;
    let alive = true, fetching = false, historyAt = 0, first = true, epoch = 0;
    const update = async () => {
      if (fetching || !alive || AppState.currentState !== 'active') return;
      fetching = true;
      const current = epoch;
      const valid = () => alive && current === epoch && AppState.currentState === 'active';
      try {
        const snapshot = await Tracking!.state();
        if (!valid()) return;
        setPollError('');
        applySnapshot(snapshot);
        if (first && !snapshot.summary && !snapshot.watchStartPending && !snapshot.phoneStartPending && [3, 4].includes(snapshot.locationPermission) && snapshot.preciseLocation) {
          first = false; await Tracking!.prepare();
        }
        if (!valid()) return;
        first = false;
        // Use the existing foreground poll; catch up in bounded chunks after a
        // long background run. Map errors never stop metrics or history loading.
        if (Tracking!.mapSnapshot) {
          try {
            for (let chunk = 0; chunk < 8; chunk++) {
              const page = await Tracking!.mapSnapshot(mapCache.revision, mapCache.points.length);
              if (!valid()) break;
              mapCache = mergeMapPage(mapCache, page);
              if (page.nextIndex >= page.total) break;
            }
            if (valid()) { mapCacheRef.current = mapCache; setMapData(mapCache); }
          } catch { if (valid()) { mapCache = emptyRunMap; mapCacheRef.current = emptyRunMap; setMapData(emptyRunMap); } }
        }
        if (Date.now() - historyAt >= 15000) {
          const history = await Tracking!.records();
          if (valid()) { setRecords(history.records); setDamaged(history.damaged); historyAt = Date.now(); }
        }
      } catch { if (valid()) setPollError('러닝 상태를 확인하지 못했어요. 잠시 후 다시 확인합니다.'); }
      finally { fetching = false; }
    };
    void update(); const timer = setInterval(update, 1000);
    const subscription = AppState.addEventListener('change', status => { epoch++; if (status === 'active') { first = true; void update(); } });
    return () => { alive = false; setMapVisible(false); clearInterval(timer); subscription.remove(); void Tracking!.cancelPreparation().catch(() => {}); };
  }, [applySnapshot]));
  const months = useMemo(() => groupByMonth(records).length, [records]);
  if (!trackingEnabled) return <Redirect href="/" />;
  const act = async (work: () => Promise<unknown>) => {
    if (actionPending.current) return; actionPending.current = true; setBusy(true); setError('');
    try { await work(); } catch (e) { setError(e instanceof Error ? e.message : '다시 시도해 주세요.'); }
    finally { actionPending.current = false; setBusy(false); await refresh().catch(() => {}); }
  };
  const current = state?.summary;
  const ready = state?.phase === 'ready';
  const preparing = state?.phase === 'preparing';
  const running = current?.status === 'running';
  const immediateStart = !!Tracking!.startImmediately;
  const awaitingPermission = state?.phoneStartPending === true;
  const watchSession = state?.watchWorkoutEnabled ? ({ running: '워치 측정 중', paused: '워치도 일시정지', permission: '워치 권한 확인 필요', blocked: '워치 측정 중단', starting: '워치 시작 중' } as Record<string, string>)[state.watchWorkoutState ?? ''] ?? '워치 연결 확인 중' : '워치 운동 연동 꺼짐';
  const gpsMessage = !running ? '일시정지한 시간은 기록에 포함하지 않아요.' : current?.lastLocation == null ? 'GPS 연결 중이에요. 시간은 측정하고 있어요.' : clock - current.lastLocation > 10 ? 'GPS 최신값을 확인하고 있어요. 러닝은 계속돼요.' : 'GPS 수신 중이에요.\n화면을 잠가도 계속 측정해요.';
  const importedHeart = current && current.heartRate == null && current.lastHeart != null ? heartImportNotice(current) : null;
  const heartMessage = state?.healthHeartState === 'failed' ? '심박을 불러오지 못했어요. 건강 앱 권한을 확인해 주세요.' : state?.healthHeartState === 'authorizing' ? '심박 권한 확인 중이에요.' : running && current?.heartRate == null ? current?.lastHeart ? '최신 심박을 기다리고 있어요.' : state?.watchWorkoutEnabled ? '워치에서 새 심박을 기다리고 있어요.' : '건강 앱에 저장된 새 심박을 기다려요.' : null;
  const recordsTop = () => Math.max(0, recordsY.current - tabHeight.current);
  const showTab = (next: RunTab) => {
    if (next === tabRef.current) return;
    tabRef.current = next;
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setTab(next);
  };
  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    scrollY.current = contentOffset.y;
    if (current) return;
    const jump = jumpTarget.current;
    if (jump && (Math.abs(contentOffset.y - jump.y) < 1 || Date.now() > jump.until)) jumpTarget.current = null;
    if (!jumpTarget.current) showTab(contentOffset.y >= recordsTop() - 24 ? 'records' : 'measure');
    // 전체 보기는 몇 달씩 그리고, 끝에 가까워지면 이전 달을 석 달씩 이어 붙인다.
    if (!loadingMore.current && recordPeriod.kind === 'all' && monthLimit < months && contentSize.height - contentOffset.y - layoutMeasurement.height < 400) {
      loadingMore.current = true; setMonthLimit(limit => limit + 3);
    }
  };
  const selectTab = (next: RunTab) => {
    const y = next === 'records' ? recordsTop() : 0;
    jumpTarget.current = { y, until: Date.now() + 800 };
    showTab(next);
    scrollRef.current?.scrollTo({ y, animated: true });
  };
  // 옮겨 가는 중에 화면을 만지면 스크롤이 그 자리에서 멈춘다. 실제 위치로 탭을 다시 정한다.
  const stopJump = () => {
    if (!jumpTarget.current || current) return;
    jumpTarget.current = null;
    showTab(scrollY.current >= recordsTop() - 24 ? 'records' : 'measure');
  };
  // 기록을 보는 중에 위쪽 안내(GPS 준비 지연 등)가 생기거나 사라지면 기록 부분이 그만큼 밀린다.
  // 같은 만큼 스크롤을 옮겨 보던 줄을 그 자리에 둔다.
  const onRecordsLayout = (y: number) => {
    const delta = y - recordsY.current;
    const keep = recordsY.current > 0 && delta !== 0 && tabRef.current === 'records' && !jumpTarget.current;
    recordsY.current = y;
    if (keep) scrollRef.current?.scrollTo({ y: Math.max(0, scrollY.current + delta), animated: false });
  };
  const choosePeriod = (period: RecordPeriod) => {
    setRecordPeriod(period); setPeriodOpen(false); setMonthLimit(3);
    requestAnimationFrame(() => scrollRef.current?.scrollTo({ y: recordsTop(), animated: false }));
  };
  const watchOn = !!state?.watchWorkoutEnabled;
  // 위치 권한 0은 아직 묻지 않은 상태다. 시작을 누를 때 묻기 때문에(FRD §2 권한과 시작) 문제로 보이지 않는다.
  const permission = state?.locationPermission ?? 0;
  const locationBlocked = !!state && permission !== 0 && (![3, 4].includes(permission) || !state.preciseLocation);
  const connections: ConnectionItem[] = [
    ready ? { title: 'GPS', status: '준비됨', tone: 'ready', symbol: 'location.fill', onPress: () => router.push('/app-permissions') }
      : awaitingPermission ? { title: 'GPS', status: '권한 확인 중', tone: 'pending', symbol: 'location', onPress: () => router.push('/app-permissions') }
      : preparing ? { title: 'GPS', status: '찾는 중', tone: 'pending', symbol: 'location', onPress: () => router.push('/app-permissions') }
      : locationBlocked ? { title: 'GPS', status: '권한 필요', tone: 'attention', symbol: 'location.slash', onPress: () => router.push('/app-permissions') }
      : { title: 'GPS', status: '시작하면 연결', tone: 'off', symbol: 'location', onPress: () => router.push('/app-permissions') },
    watchOn && !state?.watchInstalled ? { title: '워치', status: '앱 설치 필요', tone: 'attention', symbol: 'applewatch', onPress: () => setConnectionsOpen(true) }
      : { title: '워치', status: watchOn ? '켜짐' : '꺼짐', tone: watchOn ? 'ready' : 'off', symbol: 'applewatch', onPress: () => setConnectionsOpen(true) },
    { title: '건강 앱', status: state?.healthExportEnabled ? '저장 켜짐' : '저장 꺼짐', tone: state?.healthExportEnabled ? 'ready' : 'off', symbol: state?.healthExportEnabled ? 'heart.fill' : 'heart', onPress: () => setConnectionsOpen(true) },
  ];
  const compactStart = !current && tab === 'records';
  const confirmFinish = async () => {
    const id = finishRunID;
    if (!id || (await Tracking!.state()).summary?.id !== id) { setFinishRunID(null); return; }
    if (Tracking!.finishRun) await Tracking!.finishRun(id);
    else await Tracking!.finish();
    setFinishRunID(null); router.push(`/internal-run/${id}`);
  };
  return <SafeAreaView style={styles.safe} edges={current ? undefined : ['top', 'left', 'right']}>
    <ScreenHeader title="러닝" onBack={() => router.navigate('/')} right={<Pressable accessibilityRole="button" accessibilityLabel="앱 권한 확인" hitSlop={12} onPress={() => router.push('/app-permissions')}><SymbolView name="gearshape" size={19} tintColor={Colors.textMuted} /></Pressable>} />
    <ScrollView ref={scrollRef} contentContainerStyle={[runUI.body, runUI.mapBody]} stickyHeaderIndices={current ? undefined : [0]} onScroll={onScroll} scrollEventThrottle={16}
      onTouchStart={stopJump} onScrollBeginDrag={stopJump} onContentSizeChange={() => { loadingMore.current = false; }} onLayout={event => setViewport(event.nativeEvent.layout.height)}>
      {!current ? <RunRecordTabs active={tab} onSelect={selectTab} onLayout={event => { tabHeight.current = event.nativeEvent.layout.height; }} /> : null}
      {error || pollError || state?.notice ? <View style={runUI.error}><Text style={styles.notice}>{error || pollError || state?.notice}</Text></View> : null}
      {current ? <>
        <View style={measureUI.statusBar}><RunStatus label={running ? '러닝 중' : runStatus[current.status]} active={running} /><Text style={measureUI.watchStatus}>{watchSession}</Text></View>
        <RunDistanceSummary run={current} />
        <View style={measureUI.secondary}>
          <Text style={measureUI.secondaryText}>현재 {runPace(current.pace)} /km</Text>
          <Text style={measureUI.secondaryText}>케이던스 {runNumber(current.cadence)} spm</Text>
        </View>
        <RunMap key={mapData.revision ?? 'prepare'} points={mapData.points} position={mapData.position} visible={mapVisible} clock={clock} height={Math.min(220, Math.max(140, height * 0.24))} unavailable={!Tracking!.mapSnapshot} />
        <View style={{ gap: 6 }}>
          <Text style={measureUI.statusNotice}>{gpsMessage}</Text>
          {heartMessage ? <Text style={measureUI.statusNotice}>{importedHeart ? `${importedHeart}. ` : ''}{heartMessage}</Text> : null}
          {state?.watchState === 'notInstalled' ? <Text style={measureUI.statusNotice}>워치 앱 설치·업데이트 필요</Text> : null}
          {state?.watchWorkoutState === 'blocked' ? <Text style={styles.notice}>{'워치 측정이 중단됐어요. 아이폰 러닝은 계속돼요.\n워치에서 다시 시작할 수 있어요.'}</Text> : null}
          {state?.watchWorkoutState === 'permission' ? <Text style={styles.notice}>워치 Runary에서 운동 연결 권한을 확인해 주세요.</Text> : null}
          {state?.healthHeartState === 'failed' && Tracking!.reconnectHealthHeart ? <Pressable accessibilityRole="button" style={styles.smallButton} disabled={busy} onPress={() => void act(() => Tracking!.reconnectHealthHeart!())}><Text style={styles.link}>심박 다시 불러오기</Text></Pressable> : null}
          {current.incomplete ? <Text style={styles.notice}>경로 일부가 누락됐을 수 있어요.</Text> : null}
          {['disabled', 'unavailable'].includes(state?.liveActivityState ?? '') ? <Text style={styles.subtitle}>{'잠금화면 현황을 표시할 수 없어요.\n앱 권한에서 실시간 현황 설정을 확인해 주세요.'}</Text> : null}
        </View>
      </> : <>
        <RunMap key={mapData.revision ?? 'prepare'} points={mapData.points} position={mapData.position} visible={mapVisible} clock={clock} height={Math.min(240, height * 0.27)} unavailable={!Tracking!.mapSnapshot} />
        <Text style={[runUI.headline, { fontSize: 22, textAlign: 'left', lineHeight: 31 }]}>오늘의 러닝을 시작해 볼까요?</Text>
        <RunConnectionCard items={connections} />
        {state?.watchStartPending ? <Text style={styles.subtitle}>워치에서 요청한 러닝의 시작을 확인하고 있어요.</Text> : null}
      </>}
      {!current ? <RunRecordsSection records={records} damaged={damaged} period={recordPeriod} monthLimit={monthLimit} busy={busy} minHeight={viewport}
        onLayout={event => onRecordsLayout(event.nativeEvent.layout.y)}
        onOpen={id => router.push(`/internal-run/${id}`)} onRecover={id => void act(() => Tracking!.recover(id))}
        onPeriod={() => { setPeriodSheet(key => key + 1); setPeriodOpen(true); }} onClearPeriod={() => choosePeriod({ kind: 'all' })}
        damagedNotice={id => <Card><Text style={styles.notice}>읽을 수 없는 기록이 있어요. 원본은 보존했습니다.</Text><Pressable accessibilityRole="button" onPress={() => Alert.alert('이 기록 원본을 삭제할까요?', '삭제 후 복구할 수 없습니다.', [{ text: '취소', style: 'cancel' }, { text: '삭제', style: 'destructive', onPress: () => void act(() => Tracking!.deleteRecord(id)) }])}><Text style={styles.link}>손상된 기록 삭제</Text></Pressable></Card>} /> : null}
    </ScrollView>
    <View style={runUI.footer}>
      {state?.storageError && current ? <>
        <Text style={styles.notice}>{'저장되지 않은 자료가 있어요.\n마지막 저장: '}{current.lastSaved ? new Date(current.lastSaved * 1000).toLocaleTimeString('ko-KR') : '아직 없음'}</Text>
        <ThemedButton title="저장 재시도" disabled={busy} onPress={() => void act(() => Tracking!.retrySave())} />
        <ThemedButton title="마지막 저장분만 보관" variant="outline" disabled={busy || !current.lastSaved} onPress={() => Alert.alert('미저장 자료를 제외할까요?', '이미 저장된 기록은 보존해요.\n앱 종료 시 미저장 자료를 잃을 수 있어요.', [{ text: '취소', style: 'cancel' }, { text: '보관', onPress: () => void act(() => Tracking!.keepSaved()) }])} />
      </> : current ? <>
        {current.status === 'saving' ? <ThemedButton title="저장 재시도" disabled={busy} onPress={() => void act(() => Tracking!.retrySave())} /> : <View style={runUI.actions}>
          <RunAction title="종료" symbol="stop.fill" iconOnly disabled={busy} onPress={() => setFinishRunID(current.id)} />
          <RunAction title={running ? '일시정지' : Tracking!.resumeImmediately || ready ? '재개' : preparing ? 'GPS 준비 중' : 'GPS 준비'} symbol={running ? 'pause.fill' : 'play.fill'} iconOnly primary={!running} disabled={busy || (!running && !Tracking!.resumeImmediately && preparing)} onPress={() => void act(() => running ? Tracking!.pause() : Tracking!.resumeImmediately ? Tracking!.resumeImmediately() : ready ? Tracking!.resume() : Tracking!.prepare())} />
        </View>}
      </> : <>
        <View style={[runUI.actions, compactStart && { justifyContent: 'flex-end' }]}><RunAction compact={compactStart} title={awaitingPermission ? '위치 권한 확인 중' : immediateStart || ready ? '러닝 시작' : preparing ? 'GPS 준비 중' : 'GPS 준비'} symbol="play.fill" primary disabled={busy || !state || awaitingPermission || (!immediateStart && (preparing || (ready && !Tracking!.startWithHeartSource)))} onPress={() => void act(() => Tracking!.startImmediately ? Tracking!.startImmediately() : ready ? Tracking!.startWithHeartSource!('health') : Tracking!.prepare())} /></View>
        {awaitingPermission || (preparing && !immediateStart) ? <Pressable accessibilityRole="button" onPress={() => void act(() => Tracking!.cancelPreparation())} style={{ paddingVertical: 4 }}><Text style={runUI.footnote}>시작 취소</Text></Pressable> : compactStart ? null : <Text style={runUI.footnote}>{isLoggedIn() ? '위치와 기록은 이 기기에 보관하고 내 계정에 백업해요' : '위치와 기록은 이 기기에만 보관해요'}</Text>}
      </>}
    </View>
    <RecordPeriodSheet key={periodSheet} visible={periodOpen && !current} records={records} period={recordPeriod} onSelect={choosePeriod} onClose={() => setPeriodOpen(false)} />
    <RunSheet visible={connectionsOpen && !current} title="워치와 건강 앱 연결" onClose={() => setConnectionsOpen(false)}>
      <Text style={styles.subtitle}>한 번 켜두면 러닝을 시작할 때 자동으로 연결해요.</Text>
      <View style={measureUI.setting}><View style={measureUI.settingHeader}><Text style={measureUI.settingTitle}>워치 운동 연동</Text><Switch accessibilityLabel="워치 운동 연동" value={!!state?.watchWorkoutEnabled} disabled={busy || !Tracking!.setWatchWorkoutEnabled} trackColor={{ true: Colors.accent }} onValueChange={value => void act(() => Tracking!.setWatchWorkoutEnabled!(value))} /></View><Text style={styles.subtitle}>{'워치에서 심박을 측정하고 러닝 화면을 표시해요.\n다른 워치 운동이 진행 중이면 종료될 수 있어요.'}</Text></View>
      <View style={measureUI.setting}><View style={measureUI.settingHeader}><Text style={measureUI.settingTitle}>건강 앱 자동 저장</Text><Switch accessibilityLabel="건강 앱 자동 저장" value={!!state?.healthExportEnabled} disabled={busy || !Tracking!.setHealthExportEnabled} trackColor={{ true: Colors.accent }} onValueChange={value => void act(() => Tracking!.setHealthExportEnabled!(value))} /></View><Text style={styles.subtitle}>{'완료한 러닝을 건강 앱에 저장해요. 피트니스에서도 확인할 수 있어요.\n워치가 없어도 저장돼요.'}</Text></View>
      <Text style={styles.subtitle}>{'연결하지 않아도 아이폰 측정과 저장은 계속할 수 있어요.\n건강 심박 읽기는 운동 연동과 별개예요.'}</Text>
      {error ? <Text style={styles.notice}>{error}</Text> : null}
      <ThemedButton title="완료" onPress={() => setConnectionsOpen(false)} />
    </RunSheet>
    <RunSheet visible={finishRunID != null && finishRunID === current?.id} title="러닝을 종료할까요?" onClose={() => { if (!busy) setFinishRunID(null); }}>
      {current ? <Text style={styles.text}>{(current.distance / 1000).toFixed(2)} km · {runTime(current.duration)} · 평균 {runPace(current.averagePace)}</Text> : null}
      <View style={{ gap: 12 }}><Text style={styles.text}>1. 아이폰에 기록 저장</Text>{state?.watchWorkoutEnabled ? <Text style={styles.text}>2. 워치 운동 종료 요청</Text> : null}{state?.healthExportEnabled ? <Text style={styles.text}>건강 앱에도 저장해요. 결과는 기록에서 확인할 수 있어요.</Text> : <Text style={styles.subtitle}>건강 앱 자동 저장은 꺼져 있어요.</Text>}</View>
      {error ? <Text style={styles.notice}>{error}</Text> : null}
      <View style={runUI.actions}><ThemedButton title="돌아가기" variant="outline" style={{ flex: 1 }} disabled={busy} onPress={() => setFinishRunID(null)} /><ThemedButton title={busy ? '저장 중' : '종료'} style={{ flex: 1 }} disabled={busy} onPress={() => void act(confirmFinish)} /></View>
    </RunSheet>
  </SafeAreaView>;
}
