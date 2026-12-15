import { normalizeHandDrawing } from '@/lib/hand-drawing';
import { resolveRouteStyle } from '@/lib/editor-style';
import { buildPaceTimeline } from '@/lib/pace-timeline';
import { SymbolView } from 'expo-symbols';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ExportFormatToggle } from '@/components/export-format-toggle';
import { openAppPermissions } from '@/components/internal-run-entry';
import { InstagramMissingSheet } from '@/components/instagram-missing-sheet';
import { RouteThumbnail } from '@/components/route-thumbnail';
import { ScreenHeader } from '@/components/screen-header';
import { BottomToast } from '@/components/toast';
import { ThemedButton } from '@/components/ui';
import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import { clearDraft } from '@/lib/draft-store';
import { captionLines, freeCaptionLines } from '@/lib/caption-layout';
import { captionItems, isFreeCaption } from '@/lib/stamp-caption';
import { addResult } from '@/lib/results-store';
import { goBackOrHome } from '@/lib/navigation';
import { saveNoticeToast } from '@/lib/save-notice';
import { useCreationFlow } from '@/state/creation-flow';
import { holdUpdatePrompt } from '@/state/update-prompt-hold';
import { useSaveToPhotos } from '@/hooks/use-save-to-photos';
import { useInstagramShare } from '@/hooks/use-instagram-share';
import { useStillImage, type ExportFormat } from '@/hooks/use-still-image';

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
  const { draft, reset } = useCreationFlow();
  const [uiPhase, setUiPhase] = useState<UiPhase>('hidden');
  const [progress, setProgress] = useState(0);
  const [outputPath, setOutputPath] = useState<string | null>(null);
  // §1-1 영상과 사진: 들어올 때마다 영상에서 시작한다.
  const [format, setFormat] = useState<ExportFormat>('video');
  const stillImage = useStillImage(outputPath);
  const { saving, notice, dismissNotice, saveToPhotos } = useSaveToPhotos(outputPath, undefined, stillImage);
  const handleSaveToPhotos = () => saveToPhotos(format);
  const [showMissingSheet, setShowMissingSheet] = useState(false);
  const { sharing, share: handleShareToInstagram } = useInstagramShare({
    outputPath,
    backgroundImagePath: draft.backgroundImagePath ?? undefined,
    format,
    stillImage,
    onUnavailable: () => setShowMissingSheet(true),
    onShared: () => { reset(); router.replace('/'); },
  });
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
        { text: '확인', onPress: () => router.replace('/') },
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
          // 완성 시점 = 인코딩 완료 시점. 여기서만 보관함에 추가하고, 초안은 지운다
          // (홈과 보관함 FRD §2-3: 다시 편집·같은 기록으로 새로 만들기가 되려면
          // 트랙·배경 참조·편집값을 다 들고 있어야 한다).
          await addResult({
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
          });
          persisted = true;
          await clearDraft().catch((error) => console.warn('Completed result saved, draft cleanup failed', error));
          finishAfterMinHold(() => setOutputPath(result.outputPath));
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
    router.replace('/');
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
  // "3안" 전체 화면 시안(theme.ts 참고)의 S8b 공유 카드 — 배경 위에 완주 시점의
  // 경로·각인을 얹고, 그 아래 거리·날짜를 둔다. 보관함 상세(result/[id].tsx)와 같은
  // 구성이라 "완성됐고 이게 보관함에 이렇게 남는다"가 한눈에 읽힌다.
  const { selectedRun, track, backgroundImagePath } = draft;
  if (!selectedRun || !track || !backgroundImagePath) {
    return <SafeAreaView style={styles.center} />;
  }

  const savedNow = notice?.kind === 'saved';
  return (
    <View style={styles.screen}>
    <SafeAreaView style={styles.safeArea}>
      <ScreenHeader title="완성!" onBack={null} />
      <View style={styles.doneBody}>
        <View style={styles.card}>
          <RouteThumbnail
            points={track.coordinates}
            preset={draft.preset}
            routeStyle={draft.routeStyle} handDrawing={draft.handDrawing}
            transform={draft.transform}
            smoothOptions={draft.smoothOptions}
            run={selectedRun}
            stampConfig={draft.stampConfig}
            size={CARD_SIZE}
            framing="content"
            backgroundImagePath={backgroundImagePath}
          />
          <Text style={styles.cardTag}>Runary · {selectedRun.date.slice(0, 10)}</Text>
          {/* §1-1: 고른 형식을 아이콘으로만 보인다. */}
          <View style={styles.formatBadge} accessible accessibilityRole="image" accessibilityLabel={format === 'photo' ? '사진으로 보냄' : '영상으로 보냄'}>
            <SymbolView name={format === 'photo' ? 'photo' : 'play.fill'} size={format === 'photo' ? 14 : 11} tintColor={Colors.text} />
          </View>
        </View>
        <Text style={styles.distance}>
          {(selectedRun.distanceMeters / 1000).toFixed(2)}
          <Text style={styles.distanceUnit}> km</Text>
        </Text>
        <ExportFormatToggle value={format} onChange={setFormat} style={styles.formatToggle} />

        <View style={styles.actionColumn}>
          {/* §5: 인스타 공유가 우선순위 1위 — PRD 목표("우와")가 저장만으로는 안 닿는다.
              "3a" 시안 S8b: 주 버튼(인스타그램 공유) + 보조 저장을 아이콘 버튼으로 붙인
              한 줄 구성(2026-09-08, 이미지 UI 반영). 홈으로는 시안에 없지만 앱에는
              필요한 동작이라 그대로 아래 별도 버튼으로 둔다. */}
          <View style={styles.primaryRow}>
            <ThemedButton
              title="인스타그램 스토리로 공유"
              onPress={handleShareToInstagram}
              disabled={sharing}
              accessibilityRole="button"
              accessibilityState={{ disabled: sharing, busy: sharing }}
              style={styles.shareButton}
            />
            <Pressable
              onPress={handleSaveToPhotos}
              disabled={saving}
              accessibilityRole="button"
              accessibilityLabel={saving ? '기기에 저장 중' : format === 'photo' ? '사진을 기기에 저장' : '영상을 기기에 저장'}
              accessibilityState={{ disabled: saving, busy: saving }}
              style={[styles.iconButton, savedNow && styles.iconButtonDone, saving && { opacity: 0.5 }]}
              hitSlop={8}
            >
              {/* §4-4: 저장 알림이 떠 있는 동안 체크로 바뀐다. */}
              <SymbolView name={savedNow ? 'checkmark' : 'square.and.arrow.down'} size={20} tintColor={Colors.text} />
            </Pressable>
          </View>
          <ThemedButton title="홈으로" variant="outline" onPress={handleDone} />
          <Text style={styles.notice}>공유하지 않고 나가도 보관함에 완성된 결과물로 남습니다.</Text>
        </View>
      </View>

      <InstagramMissingSheet
        visible={showMissingSheet}
        description={format === 'photo' ? '대신 사진을 기기에 저장해서 나중에 올려주세요.' : '대신 기기에 저장해서 나중에 올려주세요.'}
        primaryLabel={format === 'photo' ? '사진 저장' : '기기에 저장'}
        onPrimary={() => {
          setShowMissingSheet(false);
          void handleSaveToPhotos();
        }}
        onClose={() => setShowMissingSheet(false)}
      />
    </SafeAreaView>
    <BottomToast toast={saveNoticeToast(notice, openAppPermissions)} onHide={dismissNotice} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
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
  title: { fontFamily: Fonts.sansBold, fontSize: 22, color: Colors.text },
  card: {
    width: CARD_SIZE,
    height: CARD_SIZE,
    borderRadius: Radius.card,
    overflow: 'hidden',
    backgroundColor: Colors.bgCard,
    alignItems: 'center',
  },
  formatBadge: {
    position: 'absolute',
    left: 12,
    bottom: 12,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(11,13,16,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  formatToggle: { marginTop: 6 },
  cardTag: {
    position: 'absolute',
    top: 14,
    left: 16,
    fontFamily: Fonts.sans,
    fontSize: 10,
    letterSpacing: 1.6,
    color: Colors.accent,
  },
  distance: {
    fontFamily: Fonts.sansBold,
    fontSize: 34,
    color: Colors.text,
    letterSpacing: -1.2,
    marginTop: Spacing.sm,
  },
  distanceUnit: { fontFamily: Fonts.sans, fontSize: 15, color: Colors.textMuted, letterSpacing: 0 },
  notice: { fontFamily: Fonts.sans, color: Colors.textMuted, fontSize: 11, textAlign: 'center', lineHeight: 17 },
  actionColumn: { alignSelf: 'stretch', gap: Spacing.sm, marginTop: Spacing.md },
  primaryRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  shareButton: { flex: 1 },
  iconButtonDone: { backgroundColor: 'rgba(237,241,245,0.08)' },
  iconButton: {
    width: 52,
    height: 52,
    borderRadius: Radius.pill,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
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
    fontSize: 10.5,
    letterSpacing: 1.2,
    color: Colors.textMuted,
  },
  encSpec: { fontFamily: Fonts.sans, fontSize: 10, color: Colors.textMuted, alignSelf: 'flex-start' },
  progressTrack: {
    alignSelf: 'stretch',
    height: 3,
    backgroundColor: Colors.border,
    overflow: 'hidden',
  },
  progressFill: { height: 3, backgroundColor: Colors.accent },
  cancelButton: { marginTop: Spacing.md, alignSelf: 'stretch' },
});
