import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DrawingBoard } from '@/components/drawing-board';
import { ScreenHeader } from '@/components/screen-header';
import { getSavedToken } from '@/lib/account';
import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import {
  CLIP_DRAW_SECONDS, CLIP_HOLD_SECONDS, cellProgress, errorText, getBoard, type BoardView, type ClipMode,
} from '@/lib/drawing';
import { exportableCells, renderBoardVideo, saveToPhotoLibrary } from '@/lib/drawing-export';
import InstagramStoryShare from '../../../modules/instagram-story-share/src/InstagramStoryShareModule';

// FRD: docs/specs/frd/group-drawing.md §9 이미지와 영상 만들기
// 두 가지 방식: 동시에(모든 칸의 경로가 같은 시간에) / 차례로(한 칸씩 이어서). 길이는 기존 영상과 같은 12초다.
// 화면의 미리보기는 같은 식(cellProgress)으로 움직이고, 파일은 네이티브(BoardClip.swift)가 합성한다.

const DRAW_MS = CLIP_DRAW_SECONDS * 1000;
const HOLD_MS = CLIP_HOLD_SECONDS * 1000;
const MODES: { id: ClipMode; label: string; note: string }[] = [
  { id: 'together', label: '동시에', note: '모든 칸의 경로가 같은 시간에 그려져요' },
  { id: 'sequence', label: '차례로', note: '한 칸씩 이어서 경로가 그려져요' },
];

export default function DrawingVideoScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { width: screenWidth } = useWindowDimensions();
  const [board, setBoard] = useState<BoardView | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [mode, setMode] = useState<ClipMode>('together');
  const [t, setT] = useState(0);
  const [busy, setBusy] = useState<'save' | 'story' | null>(null);
  const [percent, setPercent] = useState(0);
  const [notice, setNotice] = useState('');
  const frame = useRef<number | null>(null);
  // 같은 방식으로 이미 만든 영상은 다시 만들지 않는다
  const made = useRef<{ mode: ClipMode; path: string } | null>(null);

  useEffect(() => {
    (async () => {
      setToken(await getSavedToken());
      setBoard(await getBoard(id));
    })().catch((e) => setError(errorText(e)));
  }, [id]);

  useEffect(() => {
    if (!board) return;
    const start = Date.now();
    const tick = () => {
      setT(Math.min(1, ((Date.now() - start) % (DRAW_MS + HOLD_MS)) / DRAW_MS));
      frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
    return () => { if (frame.current !== null) cancelAnimationFrame(frame.current); };
  }, [board, mode]);

  const make = async (): Promise<string> => {
    if (!board) throw new Error('함께 그리기를 불러오지 못했어요');
    if (made.current?.mode === mode) return made.current.path;
    setPercent(0);
    const path = await renderBoardVideo(board, token, mode, (p) => setPercent(Math.round(p * 100)));
    made.current = { mode, path };
    return path;
  };

  const save = async () => {
    if (busy) return;
    setBusy('save'); setNotice('');
    try {
      const saved = await saveToPhotoLibrary(await make());
      setNotice(saved ? '사진 앱에 영상을 저장했어요' : '사진 앱 저장 권한이 필요해요. 설정에서 허용해 주세요');
    } catch (e) {
      console.warn('Board video save failed', e);
      setNotice('영상을 만들지 못했어요. 다시 시도해 주세요');
    } finally { setBusy(null); }
  };

  const story = async () => {
    if (busy) return;
    setBusy('story'); setNotice('');
    try {
      if (!(await Linking.canOpenURL('instagram-stories://share'))) {
        Alert.alert('인스타그램이 필요해요', '인스타그램 앱을 설치하면 스토리에 올릴 수 있어요. 영상으로 저장해 직접 올려도 돼요.');
        return;
      }
      await InstagramStoryShare.shareToStory(await make());
    } catch (e) {
      console.warn('Board video story share failed', e);
      Alert.alert('인스타그램으로 보내지 못했어요', '영상으로 저장한 뒤 직접 올려 주세요.');
    } finally { setBusy(null); }
  };

  // 미리보기는 경로 진행만 다르다. 칸마다 진행 비율이 달라 칸 단위로 progress를 만든다
  const count = board ? exportableCells(board).length : 0;
  const width = Math.min(screenWidth - Spacing.md * 2, 260);
  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader title="영상 만들기" />
      <View style={styles.center}>
        {board ? (
          <>
            <View style={styles.modes}>
              {MODES.map((m) => (
                <Pressable key={m.id} accessibilityRole="button" accessibilityState={{ selected: mode === m.id }}
                  disabled={!!busy} onPress={() => setMode(m.id)}
                  style={[styles.mode, mode === m.id && styles.modeOn]}>
                  <Text style={[styles.modeText, mode === m.id && styles.modeTextOn]}>{m.label}</Text>
                </Pressable>
              ))}
            </View>
            <DrawingBoard slots={board.slots} cells={board.cells} width={width} token={token} boardId={board.id}
              cellProgressOf={(index) => cellProgress(mode, index, count, t)} />
            <Text style={styles.note}>{MODES.find((m) => m.id === mode)?.note}</Text>
            {!!notice && <Text style={styles.notice}>{notice}</Text>}
          </>
        ) : error ? <Text style={styles.note}>{error}</Text> : <ActivityIndicator color={Colors.text} />}
      </View>
      {board && (
        <View style={styles.footer}>
          <Pressable style={styles.cta} accessibilityRole="button" disabled={!!busy} onPress={() => void story()}>
            {busy === 'story' ? <Text style={styles.ctaText}>영상 만드는 중 {percent}%</Text> : <Text style={styles.ctaText}>인스타그램 스토리에 올리기</Text>}
          </Pressable>
          <Pressable style={styles.secondary} accessibilityRole="button" disabled={!!busy} onPress={() => void save()}>
            {busy === 'save' ? <Text style={styles.secondaryText}>영상 만드는 중 {percent}%</Text> : <Text style={styles.secondaryText}>영상으로 저장</Text>}
          </Pressable>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.md },
  modes: { flexDirection: 'row', gap: Spacing.sm },
  mode: { height: 36, paddingHorizontal: Spacing.md, borderRadius: Radius.pill, borderWidth: 1, borderColor: Colors.borderStrong, justifyContent: 'center' },
  modeOn: { backgroundColor: Colors.accent, borderColor: Colors.accent },
  modeText: { fontFamily: Fonts.sansBold, fontSize: 13, color: Colors.text },
  modeTextOn: { color: Colors.accentText },
  note: { fontFamily: Fonts.sans, fontSize: 13, color: Colors.text },
  notice: { fontFamily: Fonts.sansBold, fontSize: 13, color: Colors.text },
  footer: { padding: Spacing.md, gap: Spacing.sm },
  cta: { height: 56, borderRadius: Radius.pill + 2, backgroundColor: Colors.accent, alignItems: 'center', justifyContent: 'center' },
  ctaText: { fontFamily: Fonts.sansBold, fontSize: 16, color: Colors.accentText },
  secondary: { height: 48, borderRadius: Radius.pill + 2, borderWidth: 1, borderColor: Colors.borderStrong, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { fontFamily: Fonts.sansBold, fontSize: 15, color: Colors.text },
});
