import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as FileSystem from 'expo-file-system/legacy';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ResultView } from '@/components/result-view';
import { ScreenHeader } from '@/components/screen-header';
import { ThemedButton } from '@/components/ui';
import { Colors, FontSize, Fonts, Spacing } from '@/constants/theme';
import { defaultBackgroundForPath } from '@/constants/default-backgrounds';
import { persistDefaultBackground } from '@/lib/background-storage';
import { goHome } from '@/lib/navigation';
import { requestDelete } from '@/lib/pending-delete';
import { getResult, type SavedResult } from '@/lib/results-store';
import { useCreationFlow } from '@/state/creation-flow';

// FRD: docs/specs/frd/home-and-library.md §2-2
// 홈에서 연 내 영상. 화면은 만들고 난 직후와 같고(result-view.tsx), 편집과 삭제는 오른쪽 위 `⋯` 안에 있다.

export default function ResultDetailScreen() {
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
  // 고쳐서 저장하고 돌아오면 영상 파일이 바뀌어 있으므로 화면이 보일 때마다 다시 읽는다
  useFocusEffect(useCallback(() => {
    if (!id) return;
    let alive = true;
    void getResult(id).then(result => {
      if (alive) setLookup({ id, result, failed: false });
    }).catch(() => {
      // 이미 보고 있는 것이 있으면 그대로 둔다
      if (alive) setLookup(now => (now?.id === id && now.result ? now : { id, result: null, failed: true }));
    });
    return () => { alive = false; };
    // attempt는 다시 불러오기를 누른 횟수다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, attempt]));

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
      if (isCurrent()) Alert.alert('배경을 확인하지 못했어요', '편집 내용은 유지했어요. 잠시 후 편집을 다시 눌러 주세요.');
      return;
    }
    if (!isCurrent()) return;
    if (!bgInfo.exists) {
      Alert.alert('배경 이미지를 다시 골라야 해요', '이전에 쓴 배경 사진을 더 이상 찾을 수 없어요. 배경만 다시 골라 주세요. 나머지 편집 내용은 그대로 유지돼요.', [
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
              sourceResultId: result.id,
            });
            router.push('/background-selection');
          },
        },
      ]);
      return;
    }
    // §2-2: 그때의 편집값 그대로 연다. 저장하면 이 결과물이 바뀐다(sourceResultId).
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
      sourceResultId: result.id,
    });
    router.push('/edit');
  };

  const handleDelete = () => {
    if (!result) return;
    editEpoch.current++;
    // 확인 창 없이 홈으로 돌아가고, 거기서 5초 동안 되돌릴 수 있다(home-and-library §2-2)
    requestDelete([{ kind: 'video', id: result.id }]);
    goHome();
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

  return <ResultView key={result.id} result={result} menu={[
    { title: '편집', icon: 'pencil', onPress: () => { void handleReEdit(); } },
    { title: '삭제', icon: 'trash', danger: true, onPress: handleDelete },
  ]} />;
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, paddingHorizontal: Spacing.lg },
  notice: { fontFamily: Fonts.sans, color: Colors.textMuted, fontSize: FontSize.note, lineHeight: 20, textAlign: 'center' },
});
