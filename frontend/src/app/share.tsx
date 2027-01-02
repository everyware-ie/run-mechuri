import { normalizeHandDrawing } from '@/lib/hand-drawing';
import { resolveRouteStyle } from '@/lib/editor-style';
import { buildPaceTimeline } from '@/lib/pace-timeline';
import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ResultView } from '@/components/result-view';
import { RouteThumbnail } from '@/components/route-thumbnail';
import { ScreenHeader } from '@/components/screen-header';
import { ThemedButton } from '@/components/ui';
import { Colors, FontSize, Fonts, Radius, Spacing } from '@/constants/theme';
import { clearDraft } from '@/lib/draft-store';
import { captionLines, freeCaptionLines } from '@/lib/caption-layout';
import { captionItems, isFreeCaption } from '@/lib/stamp-caption';
import { addResult, replaceResult, type SavedResult } from '@/lib/results-store';
import { goBackOrHome, goHome } from '@/lib/navigation';
import { deleteState } from '@/lib/pending-delete';
import { keyOf } from '@/lib/runaries';
import { useCreationFlow } from '@/state/creation-flow';
import { holdUpdatePrompt } from '@/state/update-prompt-hold';

import { isVideoBackground } from '@/lib/background-storage';
import { videoCrop } from '@/lib/video-rules';
import RouteRenderer from '../../modules/route-renderer/src/RouteRendererModule';

// FRD: docs/specs/frd/export-and-share.md
// §2-2: 공유 화면에 들어온 시점이 아니라, 인코딩이 실제로 끝난 시점에만 완성으로 친다
// (S8 리뷰에서 나온 그 모호함을 여기서는 처음부터 이렇게 설계함).
// §2-3·common-rules §6: 대기 표시 타이밍 — 0.3초 뒤 스피너, 한 번 뜨면 0.5초는 유지,
// 2초 넘기면 진행률+취소로 바뀐다. §2-4·F1·F2: 취소·실패 둘 다 편집 화면으로 돌아오고
// 편집값은 유지된다(초안은 edit.tsx가 계속 저장해둔 그대로).
//
// 이 화면은 iOS 네이티브 전용이다(렌더러·미디어 저장·인스타 공유 모두 네이티브 모듈).
// 웹은 로컬 확인용일 뿐이라 여기서는 크래시 대신 안내만 보여준다.
// §3 인스타그램 스토리 공유: shareToStory 실패는 사유(App ID 미설정·인스타 미설치
// 등)를 가리지 않고 §3-2 미설치 안내와 같은 경로(저장 유도)로 처리한다
// (docs/product/features/export-and-share.md "인스타그램 스토리 공유 착수" 참고).
// 다 만든 뒤의 화면은 홈에서 연 결과물과 같다(components/result-view.tsx).
// 디자인: "1a 야간 네온"

const CARD_SIZE = 300;

const UI_SHOW_DELAY = 300;
const UI_MIN_HOLD = 500;
const UI_PROGRESS_DELAY = 2000;

// 실기기 피드백(2026-09-08) 후속: 인코딩 중 뒤로 가서 "다음"을 다시 누르면 이전
// share.tsx 인스턴스가 언마운트되지 않은 채(expo-router push라 스택에 그대로 남음)
// 새 인스턴스가 하나 더 쌓인다. 네이티브 쪽은 generation 카운터로 옛 렌더를 스스로
// 멈추게 했지만(RouteRendererModule.swift), 옛 인스턴스의 .then/.catch 클로저는
// 여전히 살아있어서 그 결과가 나중에 도착하면 이미 최신 화면이 떠 있는데도
// router.back()이나 실패 Alert가 튀어나올 수 있다. 앱 전체에서 "가장 최근에 시작된
// 렌더만 유효하다"를 이 모듈 스코프 카운터로 표시해, 옛 인스턴스는 자기 결과가
// 와도 조용히 무시하게 한다.
let activeShareGeneration = 0;

type UiPhase = 'hidden' | 'spinner' | 'progress';

export default function ShareScreen() {
  const { draft, reset, setSourceResult } = useCreationFlow();
  const [uiPhase, setUiPhase] = useState<UiPhase>('hidden');
  const [progress, setProgress] = useState(0);
  const [outputPath, setOutputPath] = useState<string | null>(null);
  // home-and-library §2-2: 다 만든 직후 미리보기 위에 잠깐 보이는 안내. 새로 저장했는지 고친 것으로 바꿨는지 알린다.
  const [hint, setHint] = useState<string | null>(null);
  const shownAtRef = useRef<number | null>(null);
  const cancelledRef = useRef(false);
  const renderFileRef = useRef<string | null>(null);
  // FRD: app-update §4 띄우지 않을 때. 영상을 만드는 동안(결과 파일이 나오기 전)은 업데이트 안내를 미룬다.
  // 실패하거나 취소하면 이 화면이 닫히며 놓는다.
  useEffect(() => (outputPath ? undefined : holdUpdatePrompt()), [outputPath]);

  // common-rules §6 타이밍: 0.3초에 표시, 2초에 진행률·취소로 전환.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const showTimer = setTimeout(() => {
      setUiPhase('spinner');
      shownAtRef.current = Date.now();
    }, UI_SHOW_DELAY);
    const progressTimer = setTimeout(() => setUiPhase('progress'), UI_PROGRESS_DELAY);
    return () => {
      clearTimeout(showTimer);
      clearTimeout(progressTimer);
    };
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const subscription = RouteRenderer.addListener('onRenderProgress', (event) => {
      if (event.outputFileName && event.outputFileName !== renderFileRef.current) return;
      setProgress(event.progress);
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web') return; // 렌더러가 네이티브 전용이라 웹에서는 시도 자체를 안 함

    const { selectedRun, track, backgroundImagePath } = draft;
    if (!selectedRun || !track || !backgroundImagePath) {
      Alert.alert('편집 정보를 찾을 수 없어요', '처음부터 다시 해주세요.', [
        { text: '확인', onPress: goHome },
      ]);
      return;
    }

    // 한 번 표시된 대기 표시는 최소 0.5초는 유지한다(common-rules §6) — 인코딩이
    // 그보다 먼저 끝나도 화면 전환은 그만큼 늦춘다. 아예 안 떴으면(0.3초 전에 끝남)
    // 바로 전환한다.
    const finishAfterMinHold = (fn: () => void) => {
      const shownAt = shownAtRef.current;
      const remaining = shownAt ? Math.max(0, UI_MIN_HOLD - (Date.now() - shownAt)) : 0;
      setTimeout(fn, remaining);
    };

    const resultId = `${selectedRun.id}-${Date.now()}`;
    // Source identifiers stay intact in saved metadata, while the video file
    // uses the portable filename format understood by storage/recovery.
    const outputFileName = `mechuri-${resultId.replace(/[^A-Za-z0-9_-]/g, '_')}`;

    activeShareGeneration += 1;
    const myGeneration = activeShareGeneration;
    renderFileRef.current = outputFileName;

    // 배경 선택 FRD §5: 영상 배경이면 프레임마다 영상 장면을 깐다. backgroundImagePath는 첫 장면(대체용)이다.
    const backgroundVideo = isVideoBackground(draft.backgroundPhoto) ? draft.backgroundPhoto : undefined;
    const paceSamples = buildPaceTimeline(track.coordinates, selectedRun.averagePaceSecPerKm);
    RouteRenderer.renderClip({
      points: track.coordinates.map((c) => ({ latitude: c.latitude, longitude: c.longitude, ...(c.segment != null ? { segment: c.segment } : {}) })),
      backgroundImagePath,
      ...(backgroundVideo ? {
        backgroundVideoPath: backgroundVideo.sourceUri,
        backgroundVideoCrop: videoCrop(backgroundVideo),
      } : {}),
      outputFileName,
      preset: draft.preset,
      handDrawing: normalizeHandDrawing(draft.handDrawing),
      routeColor: resolveRouteStyle(draft.routeStyle).color,
      routeWidthScale: resolveRouteStyle(draft.routeStyle).widthScale,
      stampFont: draft.stampConfig.font ?? 'preset',
      ...(draft.stampConfig.textColor ? { stampTextColor: draft.stampConfig.textColor } : {}),
      transform: draft.transform,
      smooth: draft.smoothOptions.smooth,
      corner: draft.smoothOptions.corner,
      stampMode: draft.stampConfig.mode,
      stampLayout: draft.stampConfig.layout ?? 'row',
      stampItems: {
        distance: draft.stampConfig.enabled?.distance ?? false,
        time: draft.stampConfig.enabled?.time ?? false,
        pace: draft.stampConfig.enabled?.pace ?? false,
        heartRate: draft.stampConfig.enabled?.heartRate ?? false,
        date: draft.stampConfig.enabled?.date ?? false,
        place: draft.stampConfig.enabled?.place ?? false,
      },
      stampX: draft.stampConfig.position.x,
      stampY: draft.stampConfig.position.y,
      stampScale: draft.stampConfig.scale ?? 1,
      caption: draft.stampConfig.caption ?? '',
      captionLines: captionLines(draft.stampConfig.caption ?? '', draft.stampConfig),
      captionFree: isFreeCaption(draft.stampConfig),
      freeCaptions: captionItems(draft.stampConfig).map((item) => ({
        lines: freeCaptionLines(item.text, item.scale), x: item.offset.x, y: item.offset.y, scale: item.scale,
      })),
      stampHidden: draft.stampConfig.hidden ?? false,
      placeName: draft.stampConfig.placeName ?? '',
      runDate: selectedRun.date,
      distanceMeters: selectedRun.distanceMeters,
      durationSeconds: selectedRun.durationSeconds,
      averagePaceSecPerKm: selectedRun.averagePaceSecPerKm,
      paceSamples,
      // 새 프리셋 후보 속도 굵기: 미리보기와 같은 곡선(탐색용).
      averageHeartRate: selectedRun.averageHeartRate ?? null,
      activeCalories: selectedRun.activeCalories ?? null,
      averageCadence: selectedRun.averageCadence ?? null,
      elevationAscendedMeters: selectedRun.elevationAscendedMeters ?? null,
    })
      .then(async (result) => {
        let persisted = false;
        try {
          if (myGeneration !== activeShareGeneration) return; // 대체된 옛 인스턴스 — 무시
          if (cancelledRef.current) {
            goBackOrHome();
            return;
          }
          // 완성 시점 = 인코딩 완료 시점. 여기서만 홈에 저장하고 초안은 지운다(홈 FRD §2-3: 다시
          // 편집하려면 트랙·배경 참조·편집값을 다 들고 있어야 한다). 있던 결과물을 고친 것이면 그
          // 자리의 것을 바꾼다. 취소하거나 실패하면 여기까지 오지 않아 원래 영상이 남는다(§2-2).
          const made: SavedResult = {
            id: resultId,
            run: selectedRun,
            runDate: selectedRun.date,
            distanceMeters: selectedRun.distanceMeters,
            track,
            preset: draft.preset,
            routeStyle: draft.routeStyle,
            handDrawing: draft.handDrawing,
            transform: draft.transform,
            smoothOptions: draft.smoothOptions,
            stampConfig: draft.stampConfig,
            backgroundImagePath,
            backgroundPhoto: draft.backgroundPhoto,
            outputPath: result.outputPath,
            createdAt: new Date().toISOString(),
          };
          const source = draft.sourceResultId;
          let replaced = false;
          // 지우고 아직 되돌릴 수 있는 것은 지운 것으로 본다. 곧 지워질 자리에 새 영상을 넣지 않는다
          if (source && !deleteState().gone.has(keyOf({ kind: 'video', id: source }))) replaced = await replaceResult(source, made);
          else await addResult(made);
          persisted = true;
          await clearDraft().catch((error) => console.warn('Completed result saved, draft cleanup failed', error));
          setSourceResult(replaced && source ? source : resultId);
          finishAfterMinHold(() => {
            setHint(replaced ? '고친 영상으로 바꿨어요' : '홈에 저장했어요');
            setOutputPath(result.outputPath);
          });
        } finally {
          if (result.jobId) RouteRenderer.finishRender?.(result.jobId, persisted);
        }
      })
      .catch((error) => {
        if (myGeneration !== activeShareGeneration) return; // 대체된 옛 인스턴스 — 조용히 종료
        if (cancelledRef.current) {
          // F2: 취소하면 편집 화면으로 돌아오고 편집값은 그대로다. 사용자가 직접
          // 멈춘 거라 설명이 필요 없다.
          goBackOrHome();
          return;
        }
        // 실기기 피드백(2026-09-03): 실패 원인을 그냥 버리고 있어서 "왜" 실패했는지
        // 알 방법이 없었다 — 배경 이미지 경로가 더 이상 유효하지 않은 경우(재설치로
        // 캐시 경로가 깨진 "다시 편집" 등) 등을 나중에 추적할 수 있게 최소한 로그는
        // 남긴다.
        console.warn('RouteRenderer.renderClip failed', error);
        // F1·F3: 실패도 편집 화면으로 돌아오고 편집값은 그대로다. 무엇이 안 됐는지
        // 알리고, "다음"을 다시 누르는 게 재시도 경로다.
        Alert.alert('결과물을 만들지 못했어요', '편집 내용은 그대로예요. 편집 화면에서 다시 완료를 눌러주세요.', [
          { text: '확인', onPress: () => { if (myGeneration === activeShareGeneration) goBackOrHome(); } },
        ]);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCancel = () => {
    cancelledRef.current = true;
    RouteRenderer.cancelRender();
  };

  const handleDone = () => {
    reset();
    goHome();
  };

  if (Platform.OS === 'web') {
    return (
      <SafeAreaView style={styles.center}>
        <Text style={styles.title}>이 화면은 iOS 전용이에요</Text>
        <Text style={styles.notice}>렌더링·저장 둘 다 네이티브 모듈이라 웹에서는 확인 안 돼요.</Text>
        <ThemedButton title="홈으로" onPress={handleDone} />
      </SafeAreaView>
    );
  }

  if (!outputPath) {
    if (uiPhase === 'hidden') return <SafeAreaView style={styles.center} />;

    if (uiPhase === 'spinner') {
      return (
        <SafeAreaView style={styles.center}>
          <ActivityIndicator color={Colors.accent} />
          <Text style={styles.notice}>결과물 만드는 중...</Text>
        </SafeAreaView>
      );
    }

    // uiPhase === 'progress' — "3안" 시안 S8a 인코딩 중.
    const pct = Math.round(progress * 100);
    const encTrack = draft.track;
    return (
      <SafeAreaView style={styles.safeArea}>
        <ScreenHeader title="내보내기" onBack={null} />
        <View style={styles.doneBody}>
          <View style={styles.encCard}>
            {encTrack && draft.selectedRun && draft.backgroundImagePath && (
              <RouteThumbnail
                points={encTrack.coordinates}
                preset={draft.preset}
                routeStyle={draft.routeStyle} handDrawing={draft.handDrawing}
                transform={draft.transform}
                smoothOptions={draft.smoothOptions}
                run={draft.selectedRun}
                stampConfig={draft.stampConfig}
                size={CARD_SIZE}
                framing="content"
                backgroundImagePath={draft.backgroundImagePath}
              />
            )}
            <View style={styles.encOverlay}>
              <Text style={styles.encPct}>{pct}%</Text>
              <Text style={styles.encLabel}>영상으로 만드는 중</Text>
            </View>
          </View>

          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${pct}%` }]} />
          </View>
          <Text style={styles.encSpec}>12초 · 1080×1920</Text>

          <ThemedButton title="취소" variant="outline" onPress={handleCancel} style={styles.cancelButton} />
          <Text style={styles.notice}>
            {'다른 앱을 보거나 화면을 잠가도 계속 만들어요.\n시스템이 중단하면 편집 내용을 유지해요.'}
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  // §2-2: 여기까지 왔으면 인코딩이 끝났고, 편집 정보(트랙·배경·기록)는 다 있다.
  const { selectedRun, track, backgroundImagePath } = draft;
  if (!selectedRun || !track || !backgroundImagePath) {
    return <SafeAreaView style={styles.center} />;
  }
  return (
    <ResultView
      result={{ ...draft, run: selectedRun, track, backgroundImagePath, outputPath }}
      hint={hint} onHintDone={() => setHint(null)} onShared={handleDone}
      right={(
        <Pressable onPress={handleDone} hitSlop={12} accessibilityRole="button" accessibilityLabel="홈으로">
          <SymbolView name="xmark" size={19} tintColor={Colors.text} />
        </Pressable>
      )} />
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.bg },
  center: {
    flex: 1,
    backgroundColor: Colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.lg,
    gap: Spacing.sm,
  },
  doneBody: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.lg,
    gap: Spacing.sm,
  },
  title: { fontFamily: Fonts.sansBold, fontSize: FontSize.group, color: Colors.text },
  notice: { fontFamily: Fonts.sans, color: Colors.textMuted, fontSize: FontSize.note, textAlign: 'center', lineHeight: 20 },
  encCard: {
    width: CARD_SIZE,
    height: CARD_SIZE,
    borderRadius: Radius.card,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.bgCard,
    alignItems: 'center',
  },
  encOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(11,13,16,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  encPct: { fontFamily: Fonts.sansBold, fontSize: 40, color: Colors.accent, letterSpacing: -1.6 },
  encLabel: {
    fontFamily: Fonts.sans,
    fontSize: FontSize.note,
    letterSpacing: 1.2,
    color: Colors.textMuted,
  },
  encSpec: { fontFamily: Fonts.sans, fontSize: FontSize.note, color: Colors.textMuted, alignSelf: 'flex-start' },
  progressTrack: {
    alignSelf: 'stretch',
    height: 3,
    backgroundColor: Colors.border,
    overflow: 'hidden',
  },
  progressFill: { height: 3, backgroundColor: Colors.accent },
  cancelButton: { marginTop: Spacing.md, alignSelf: 'stretch' },
});
