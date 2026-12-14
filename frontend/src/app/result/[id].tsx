import { SymbolView } from 'expo-symbols';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as FileSystem from 'expo-file-system/legacy';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ExportFormatToggle } from '@/components/export-format-toggle';
import { openAppPermissions } from '@/components/internal-run-entry';
import { InstagramMissingSheet } from '@/components/instagram-missing-sheet';
import { RouteThumbnail } from '@/components/route-thumbnail';
import { ResultVideoPreview } from '@/components/result-video-preview';
import { ScreenHeader } from '@/components/screen-header';
import { BottomToast } from '@/components/toast';
import { ThemedButton } from '@/components/ui';
import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import { defaultBackgroundForPath } from '@/constants/default-backgrounds';
import { persistDefaultBackground } from '@/lib/background-storage';
import { deleteResult, getResult, type SavedResult } from '@/lib/results-store';
import { isSampleRun } from '@/lib/sample-run';
import { saveNoticeToast } from '@/lib/save-notice';
import { useCreationFlow } from '@/state/creation-flow';
import { useSaveToPhotos } from '@/hooks/use-save-to-photos';
import { useInstagramShare } from '@/hooks/use-instagram-share';
import { useStillImage, type ExportFormat } from '@/hooks/use-still-image';

// FRD: docs/specs/frd/home-and-library.md §2-2
// "보기 / 공유 / 다시 편집 / 삭제". 2026-12-05 같은 기록으로 새로 만들기를 빼고(홈의 새로
// 만들기에서 같은 기록을 고른다) 삭제를 오른쪽 위 휴지통으로 옮겼다. 공유와 저장은
// 영상·사진 중 고른 형식을 따른다(export-and-share §1-1).
// 썸네일 아래 전용 컨트롤로 보관한 완성 영상을 같은 자리에서 재생한다.
// 공유(2026-09-08 추가): mp4가 이미 outputPath에 있으므로 share.tsx처럼 다시 인코딩할
// 필요 없이 바로 인스타그램 스토리로 넘긴다.

// common-rules §9: 이 화면은 공유 줄과 다시 편집을 화면 아래에 붙이므로(bottomGroup) 토스트를 그 위에 띄운다.
// 아래 여백(Spacing.lg) + 버튼 두 줄(52 + 간격 + 52) + 띄울 간격 8 − 토스트 기본 간격 12.
const TOAST_ABOVE_ACTIONS = Spacing.lg + 52 + Spacing.sm + 52 + 8 - 12;

export default function ResultDetailScreen() {
  const { width, height } = useWindowDimensions();
  const previewSize = Math.min(360, Math.max(1, width - Spacing.md * 2));
  const previewHeight = Math.round(Math.min(previewSize * 1.25, Math.max(previewSize, height * 0.5)));
  const { id } = useLocalSearchParams<{ id: string }>();
  const { loadDraft } = useCreationFlow();
  const [lookup, setLookup] = useState<{ id: string; result: SavedResult | null; failed: boolean }>();
  const [attempt, setAttempt] = useState(0);
  const result = !id ? null : lookup?.id === id ? lookup.result : undefined;
  const editEpoch = useRef(0);
  const focused = useRef(false);
  useFocusEffect(useCallback(() => {
    if (!id) return;
    focused.current = true;
    const subscription = AppState.addEventListener('change', state => { if (state === 'background') editEpoch.current++; });
    return () => { focused.current = false; editEpoch.current++; subscription.remove(); };
  }, [id]));
  const beginEdit = () => {
    const token = ++editEpoch.current;
    return () => focused.current && token === editEpoch.current;
  };
  const [showMissingSheet, setShowMissingSheet] = useState(false);
  // export-and-share §1-1: 들어올 때마다 영상에서 시작한다.
  const [format, setFormat] = useState<ExportFormat>('video');
  const stillImage = useStillImage(result?.outputPath);
  const { sharing, share: handleShareToInstagram } = useInstagramShare({
    outputPath: result?.outputPath,
    backgroundImagePath: result?.backgroundImagePath,
    format,
    stillImage,
    onUnavailable: () => setShowMissingSheet(true),
  });
  const { saving, notice, dismissNotice, saveToPhotos } = useSaveToPhotos(result?.outputPath, undefined, stillImage);
  const handleSaveToPhotos = () => saveToPhotos(format);

  useEffect(() => {
    if (!id) return;
    let alive = true;
    void getResult(id).then(result => {
      if (alive) setLookup({ id, result, failed: false });
    }).catch(() => {
      if (alive) setLookup({ id, result: null, failed: true });
    });
    return () => { alive = false; };
  }, [id, attempt]);

  const handleReEdit = async () => {
    if (!result) return;
    const isCurrent = beginEdit();
    // 실기기 피드백(2026-09-03): "다시 편집 → 결과물을 만들지 못했어요" — 예전에
    // 만든 결과물의 backgroundImagePath가 그 사이 앱이 재설치되거나(새 dev-client
    // 빌드 등) 저장공간 부족으로 iOS가 캐시를 정리해서 더 이상 못 찾는 경우가
    // 있다(background-selection.tsx가 이제 documentDirectory에 복사해 두지만,
    // 이 fix 이전에 만들어진 결과물은 여전히 옛 경로를 들고 있다). 편집을 다
    // 해놓고 마지막(공유 화면) 단계에서야 실패하면 그동안의 편집이 헛수고가
    // 되니, 시작하기 전에 미리 확인해서 배경만 다시 고르게 안내한다 — 나머지
    // 편집값(프리셋·변형·다듬기·각인)은 그대로 유지.
    let bgInfo: FileSystem.FileInfo;
    let backgroundImagePath = result.backgroundImagePath;
    try {
      bgInfo = await FileSystem.getInfoAsync(backgroundImagePath);
      if (!isCurrent()) return;
      const bundled = !result.backgroundPhoto && defaultBackgroundForPath(backgroundImagePath);
      if (!bgInfo.exists && bundled) {
        backgroundImagePath = await persistDefaultBackground(bundled);
        if (!isCurrent()) return;
        bgInfo = await FileSystem.getInfoAsync(backgroundImagePath);
      }
    }
    catch {
      if (isCurrent()) Alert.alert('배경을 확인하지 못했어요', '편집 내용은 유지했어요. 잠시 후 다시 편집을 눌러 주세요.');
      return;
    }
    if (!isCurrent()) return;
    if (!bgInfo.exists) {
      Alert.alert('배경 이미지를 다시 골라야 해요', '이전에 쓴 배경 사진을 더 이상 찾을 수 없어요. 배경만 다시 골라주세요 — 나머지 편집 내용은 그대로 유지됩니다.', [
        {
          text: '확인',
          onPress: () => {
            if (!isCurrent()) return;
            loadDraft({
              backgroundImagePath: null,
              backgroundPhoto: undefined,
              selectedRun: result.run,
              track: result.track,
              preset: result.preset,
              routeStyle: result.routeStyle,
              handDrawing: result.handDrawing,
              transform: result.transform,
              smoothOptions: result.smoothOptions,
              stampConfig: result.stampConfig,
            });
            router.push('/background-selection');
          },
        },
      ]);
      return;
    }
    // §2-2: "다시 편집"은 그때의 편집값 그대로 연다.
    loadDraft({
      selectedRun: result.run,
      track: result.track,
      backgroundImagePath,
      backgroundPhoto: result.backgroundPhoto,
      preset: result.preset,
      routeStyle: result.routeStyle,
      handDrawing: result.handDrawing,
      transform: result.transform,
      smoothOptions: result.smoothOptions,
      stampConfig: result.stampConfig,
    });
    router.push('/edit');
  };

  const handleDelete = () => {
    if (!result) return;
    editEpoch.current++;
    Alert.alert('결과물을 삭제할까요?', '되돌릴 수 없어요.', [
      { text: '취소', style: 'cancel' },
      {
        text: '삭제',
        style: 'destructive',
        onPress: async () => {
          await deleteResult(result.id);
          router.replace('/');
        },
      },
    ]);
  };

  if (result === undefined) return <SafeAreaView style={styles.safeArea}>
    <ScreenHeader title="결과물" />
    <View style={styles.center}><ActivityIndicator color={Colors.accent} accessibilityLabel="결과물 불러오는 중" /></View>
  </SafeAreaView>;
  if (result === null) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <ScreenHeader title="결과물" />
        <View style={styles.center}>
          <Text style={styles.notice}>{lookup?.failed ? '결과물을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.' : '결과물을 찾을 수 없어요.'}</Text>
          {lookup?.failed && <ThemedButton title="다시 불러오기" variant="outline" onPress={() => { setLookup(undefined); setAttempt(value => value + 1); }} />}
        </View>
      </SafeAreaView>
    );
  }

  const savedNow = notice?.kind === 'saved';
  return (
    <View style={styles.screen}>
    <SafeAreaView style={styles.safeArea}>
      <ScreenHeader title="결과물" right={
        <Pressable onPress={handleDelete} accessibilityRole="button" accessibilityLabel="결과물 삭제" hitSlop={10} style={styles.headerIcon}>
          <SymbolView name="trash" size={19} tintColor={Colors.textMuted} />
        </Pressable>
      } />
      <ScrollView contentContainerStyle={styles.container}>
        <ResultVideoPreview key={result.outputPath} uri={result.outputPath} size={previewSize} height={previewHeight}
          metadata={<>
            <Text style={styles.distance}>{(result.distanceMeters / 1000).toFixed(2)}km</Text>
            <Text style={styles.meta}>{isSampleRun(result.run) ? '샘플 기록 · ' : ''}{result.runDate.slice(0, 10)}</Text>
          </>}>
          <RouteThumbnail
            points={result.track.coordinates}
            preset={result.preset}
            routeStyle={result.routeStyle} handDrawing={result.handDrawing}
            transform={result.transform}
            smoothOptions={result.smoothOptions}
            run={result.run}
            stampConfig={result.stampConfig}
            backgroundImagePath={result.backgroundImagePath}
            framing="content"
            size={previewSize}
            height={previewHeight}
          />
        </ResultVideoPreview>
        <View style={styles.bottomGroup}>
        <ExportFormatToggle value={format} onChange={setFormat} />
        <View style={styles.actionColumn}>
          {/* share.tsx S8b와 같은 구성(2026-09-08): 주 버튼(인스타그램 공유) + 저장
              아이콘 버튼 한 줄. */}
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
              <SymbolView name={savedNow ? 'checkmark' : 'square.and.arrow.down'} size={20} tintColor={Colors.text} />
            </Pressable>
          </View>
          <ThemedButton title="다시 편집" variant="outline" onPress={handleReEdit} />
        </View>
        </View>
      </ScrollView>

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
    <BottomToast toast={saveNoticeToast(notice, openAppPermissions)} onHide={dismissNotice} bottomOffset={TOAST_ABOVE_ACTIONS} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  safeArea: { flex: 1, backgroundColor: Colors.bg },
  headerIcon: { width: 40, height: 40, alignItems: 'flex-end', justifyContent: 'center' },
  center: { flex: 1, backgroundColor: Colors.bg, alignItems: 'center', justifyContent: 'center' },
  container: { flexGrow: 1, alignItems: 'center', paddingHorizontal: Spacing.md, paddingTop: 8, paddingBottom: Spacing.lg, gap: 12 },
  distance: { fontFamily: Fonts.sansBold, fontSize: 22, color: Colors.text },
  meta: { fontFamily: Fonts.sans, fontSize: 11, color: Colors.textMuted, marginTop: 2 },
  notice: { fontFamily: Fonts.sans, color: Colors.textMuted, fontSize: 12 },
  // 화면이 길어 남는 자리는 미리보기 아래로 모으고, 전환과 버튼은 늘 화면 아래에 붙인다.
  bottomGroup: { marginTop: 'auto', alignSelf: 'stretch', alignItems: 'center', gap: 12 },
  actionColumn: { alignSelf: 'stretch', gap: Spacing.sm, marginTop: 4 },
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
});
