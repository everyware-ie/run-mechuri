import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Linking, PixelRatio, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DrawingBoard } from '@/components/drawing-board';
import { ScreenHeader } from '@/components/screen-header';
import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import { getSavedToken } from '@/lib/account';
import { FRAME, errorText, getBoard, type BoardView } from '@/lib/drawing';
import { exportableCells, saveToPhotoLibrary } from '@/lib/drawing-export';
import { useBoardImage } from '@/hooks/use-board-image';
import InstagramStoryShare from '../../../modules/instagram-story-share/src/InstagramStoryShareModule';

// FRD: docs/specs/frd/group-drawing.md §9 이미지와 영상 만들기
// 판을 9:16 이미지로 저장하거나 스토리에 올린다. 영상은 다음 화면에서 만든다.

export default function DrawingResultScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { width: screenWidth } = useWindowDimensions();
  const [board, setBoard] = useState<BoardView | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<'save' | 'story' | null>(null);
  const [notice, setNotice] = useState('');
  const captureRef = useRef<View>(null);
  const loadedRef = useRef(0);

  useEffect(() => {
    (async () => {
      setToken(await getSavedToken());
      setBoard(await getBoard(id));
    })().catch((e) => setError(errorText(e)));
  }, [id]);

  const expected = board ? exportableCells(board).length : 0;
  const readLoaded = useCallback(() => loadedRef.current, []);
  const makeImage = useBoardImage(captureRef, expected, readLoaded);

  // 1080x1920 픽셀이 되도록 화면 배율로 나눈 크기로 그린다
  const ratio = PixelRatio.get();
  const captureWidth = FRAME.width / ratio;
  const previewWidth = Math.min(screenWidth - Spacing.md * 2, 260);

  const save = async () => {
    if (busy) return;
    setBusy('save'); setNotice('');
    try {
      const saved = await saveToPhotoLibrary(await makeImage());
      setNotice(saved ? '사진 앱에 저장했어요' : '사진 앱 저장 권한이 필요해요. 설정에서 허용해 주세요');
    } catch (e) {
      console.warn('Board image save failed', e);
      setNotice('이미지를 저장하지 못했어요. 다시 시도해 주세요');
    } finally { setBusy(null); }
  };

  const story = async () => {
    if (busy) return;
    setBusy('story'); setNotice('');
    try {
      if (!(await Linking.canOpenURL('instagram-stories://share'))) {
        Alert.alert('인스타그램이 필요해요', '인스타그램 앱을 설치하면 스토리에 올릴 수 있어요. 이미지로 저장해 직접 올려도 돼요.');
        return;
      }
      await InstagramStoryShare.shareImageToStory(await makeImage());
    } catch (e) {
      console.warn('Board story share failed', e);
      Alert.alert('인스타그램으로 보내지 못했어요', '이미지로 저장한 뒤 직접 올려 주세요.');
    } finally { setBusy(null); }
  };

  return (
    <View style={styles.root}>
      {board && (
        <View ref={captureRef} collapsable={false} pointerEvents="none"
          style={{ position: 'absolute', left: 0, top: 0, width: captureWidth, height: FRAME.height / ratio }}>
          <DrawingBoard slots={board.slots} cells={board.cells} width={captureWidth} token={token} boardId={board.id}
            onImageLoad={() => { loadedRef.current += 1; }} />
        </View>
      )}
      <SafeAreaView style={styles.safe}>
        <ScreenHeader title="이미지와 영상" />
        <ScrollView contentContainerStyle={styles.body}>
          {board ? (
            <>
              <DrawingBoard slots={board.slots} cells={board.cells} width={previewWidth} token={token} boardId={board.id} />
              <Text style={styles.note}>1080 × 1920 이미지로 저장돼요</Text>
              {!!notice && <Text style={styles.notice}>{notice}</Text>}
            </>
          ) : error ? <Text style={styles.note}>{error}</Text> : <ActivityIndicator color={Colors.text} />}
        </ScrollView>
        {board && (
          <View style={styles.footer}>
            <Pressable style={styles.cta} accessibilityRole="button" disabled={!!busy} onPress={() => void story()}>
              {busy === 'story' ? <ActivityIndicator color={Colors.accentText} /> : <Text style={styles.ctaText}>인스타그램 스토리에 올리기</Text>}
            </Pressable>
            <Pressable style={styles.secondary} accessibilityRole="button" disabled={!!busy} onPress={() => void save()}>
              {busy === 'save' ? <ActivityIndicator color={Colors.text} /> : <Text style={styles.secondaryText}>이미지로 저장</Text>}
            </Pressable>
            <Pressable style={styles.secondary} accessibilityRole="button" disabled={!!busy}
              onPress={() => router.push({ pathname: '/drawing/video', params: { id: board.id } })}>
              <Text style={styles.secondaryText}>경로가 움직이는 영상 만들기</Text>
            </Pressable>
          </View>
        )}
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.bg },
  safe: { flex: 1, backgroundColor: Colors.bg },
  body: { alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.md },
  note: { fontFamily: Fonts.sans, fontSize: 12, color: Colors.textMuted },
  notice: { fontFamily: Fonts.sansBold, fontSize: 13, color: Colors.text },
  footer: { padding: Spacing.md, gap: Spacing.sm },
  cta: { height: 56, borderRadius: Radius.pill + 2, backgroundColor: Colors.accent, alignItems: 'center', justifyContent: 'center' },
  ctaText: { fontFamily: Fonts.sansBold, fontSize: 15, color: Colors.accentText },
  secondary: { height: 48, borderRadius: Radius.pill + 2, borderWidth: 1, borderColor: Colors.borderStrong, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { fontFamily: Fonts.sansBold, fontSize: 15, color: Colors.text },
});
