import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DrawingBoard } from '@/components/drawing-board';
import { ScreenHeader } from '@/components/screen-header';
import { getSavedToken } from '@/lib/account';
import { Colors, Fonts, Spacing } from '@/constants/theme';
import { errorText, getBoard, type BoardView } from '@/lib/drawing';

// FRD: docs/specs/frd/group-drawing.md §9 영상 만들기
// 네 경로가 같은 시간에 함께 그려진다. 길이는 기존 영상과 같은 12초다.
// mp4로 합성해 스토리에 올리는 단계는 네이티브(route-renderer) 작업이 남아 있어 이 화면은 미리보기까지다.

const DURATION_MS = 12000;
// 끝까지 그린 뒤 잠깐 멈췄다가 다시 시작한다
const HOLD_MS = 1500;

export default function DrawingVideoScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { width: screenWidth } = useWindowDimensions();
  const [board, setBoard] = useState<BoardView | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState(0);
  const frame = useRef<number | null>(null);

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
      const t = (Date.now() - start) % (DURATION_MS + HOLD_MS);
      setProgress(Math.min(1, t / DURATION_MS));
      frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
    return () => { if (frame.current !== null) cancelAnimationFrame(frame.current); };
  }, [board]);

  const width = Math.min(screenWidth - Spacing.md * 2, 300);
  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader title="영상 미리보기" />
      <View style={styles.center}>
        {board ? (
          <>
            <DrawingBoard layout={board.layout} cells={board.cells} width={width} token={token} boardId={board.id} progress={progress} />
            <Text style={styles.note}>네 경로가 같은 시간에 함께 그려져요</Text>
            <Text style={styles.pending}>영상 파일로 저장하고 스토리에 올리는 기능은 준비 중이에요</Text>
          </>
        ) : error ? <Text style={styles.note}>{error}</Text> : <ActivityIndicator color={Colors.text} />}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.md },
  note: { fontFamily: Fonts.sans, fontSize: 13, color: Colors.text },
  pending: { fontFamily: Fonts.sans, fontSize: 12, color: Colors.textMuted },
});
