import { useLocalSearchParams } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BoardPoster, posterHeight } from '@/components/board-poster';
import { ExportFormatToggle } from '@/components/export-format-toggle';
import { InstagramMissingSheet } from '@/components/instagram-missing-sheet';
import { Loading } from '@/components/loading';
import { ScreenHeader } from '@/components/screen-header';
import { BigButton } from '@/components/sheet';
import { BottomToast, type ToastContent } from '@/components/toast';
import { Colors, Fonts, Spacing } from '@/constants/theme';
import { useBoard } from '@/hooks/use-board';
import { THUMBNAIL_WAIT_MS, loadPhotoLibrary, within } from '@/hooks/use-save-to-photos';
import { useToday } from '@/hooks/use-on-show';
import type { ExportFormat } from '@/hooks/use-still-image';
import { fetchMe } from '@/lib/account';
import { FRAME, myCell, type BoardView } from '@/lib/drawing';
import { posterTiles, renderBoardPhoto, renderBoardVideo, type PosterSeat } from '@/lib/drawing-export';
import { seatText } from '@/lib/runaries';
import InstagramStoryShare from '../../../modules/instagram-story-share/src/InstagramStoryShareModule';
import RouteRenderer from '../../../modules/route-renderer/src/RouteRendererModule';

// FRD: docs/specs/frd/group-drawing.md §9 저장하고 공유하기 화면
// 보이는 것을 그대로 올리고 저장한다. 옆으로 넘기면 안 올린 사람의 빈 자리까지 담은 한 장이 나온다.

const PAD = Spacing.md;

/** 안 올린 사람의 자리. 끝날 때까지 안 올렸으면 내 자리도 맨 아래에 둔다(FRD §4). */
function seatsOf(board: BoardView, today: string, nickname: string | null): PosterSeat[] {
  const seats = (board.waiting ?? []).map(({ key, name }) => ({ key, name }));
  // 닉네임을 아직 모르면 뺀다. 이름 없는 자리를 밖에 내보내지 않는다
  if (board.closed && !myCell(board) && nickname) seats.push({ key: board.myKey ?? '', name: nickname });
  return seats.map((s) => ({ ...s, text: seatText(board.id, s.key, today, board.closed) }));
}

type Busy = { action: 'save' | 'story'; percent: number | null };

export default function DrawingResultScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const { board, token, error, reload } = useBoard(id);
  const today = useToday();
  const [nickname, setNickname] = useState<string | null>(null);
  // 들어올 때마다 영상과 꽉 채운 것에서 시작한다. 안 올린 친구의 이름이 모르고 나가지 않게 고른 것을 기억하지 않는다
  const [format, setFormat] = useState<ExportFormat>('video');
  const [page, setPage] = useState(0);
  const [area, setArea] = useState({ width: 0, height: 0 });
  const [footer, setFooter] = useState(0);
  const [busy, setBusy] = useState<Busy | null>(null);
  const [toast, setToast] = useState<ToastContent | null>(null);
  const [noInstagram, setNoInstagram] = useState(false);
  const pager = useRef<ScrollView>(null);
  const toastKey = useRef(0);
  const working = useRef(false);
  const alive = useRef(true);

  // 내 닉네임은 내 빈 자리에만 쓴다
  const needName = !!board?.closed && !myCell(board);
  useEffect(() => {
    if (!needName || !token) return;
    let on = true;
    fetchMe(token).then((me) => { if (on && me?.nickname) setNickname(me.nickname); }, () => {});
    return () => { on = false; };
  }, [needName, token]);
  useEffect(() => {
    alive.current = true;
    // 만드는 중에 나가면 멈춘다
    return () => { alive.current = false; if (working.current) RouteRenderer.cancelRender(); };
  }, []);

  const posters = useMemo(() => {
    if (!board) return [];
    const seats = seatsOf(board, today, nickname);
    return [posterTiles(board), ...(seats.length > 0 ? [posterTiles(board, seats)] : [])];
  }, [board, today, nickname]);
  const shown = Math.min(page, posters.length - 1);
  const tiles = posters[shown];

  // 같은 것을 이미 만들었으면 다시 만들지 않는다. 내용이 바뀌면 tiles가 새로 와서 저절로 버려진다
  const made = useRef(new WeakMap<object, Partial<Record<ExportFormat, string>>>());
  const make = useCallback(async (want: ExportFormat, onProgress?: (p: number) => void): Promise<string> => {
    const files = made.current.get(tiles) ?? {};
    const old = files[want];
    if (old) return old;
    const source = { boardId: id, tiles, token };
    const path = want === 'video' ? await renderBoardVideo(source, onProgress) : await renderBoardPhoto(source);
    made.current.set(tiles, { ...made.current.get(tiles), [want]: path });
    return path;
  }, [id, tiles, token]);

  const show = (content: Omit<ToastContent, 'key'>) => { if (alive.current) setToast({ ...content, key: ++toastKey.current }); };
  /** 두 버튼이 함께 돌지 않게 하고, 영상이면 얼마나 만들었는지 보인다. */
  const run = async (action: Busy['action'], work: (onProgress: (p: number) => void) => Promise<void>) => {
    if (working.current || !tiles) return;
    working.current = true;
    setBusy({ action, percent: null });
    setToast(null);
    try {
      await work((p) => { if (alive.current) setBusy({ action, percent: Math.round(p * 100) }); });
    } finally {
      working.current = false;
      if (alive.current) setBusy(null);
    }
  };

  const save = () => run('save', async (onProgress) => {
    try {
      const { requestPermissionsAsync, saveToLibraryAsync } = await loadPhotoLibrary();
      if ((await requestPermissionsAsync(true)).status !== 'granted') {
        show({ title: '사진 앱 권한이 필요해요', icon: 'alert', actionLabel: '설정 열기', onAction: () => { void Linking.openSettings(); } });
        return;
      }
      await saveToLibraryAsync(await make(format, onProgress));
      // 작은 그림을 못 만들거나 늦어도 저장은 됐다
      const thumbnail = await within(make('photo'), THUMBNAIL_WAIT_MS);
      show({ title: format === 'video' ? '영상을 저장했어요' : '사진을 저장했어요', thumbnail, icon: 'check' });
    } catch (e) {
      console.warn('Board save failed', e);
      show({ title: '저장하지 못했어요', icon: 'alert', actionLabel: '다시 시도', onAction: () => { void saveRef.current(); } });
    }
  });
  const saveRef = useRef(save);
  useEffect(() => { saveRef.current = save; });

  const story = () => run('story', async (onProgress) => {
    try {
      if (!(await Linking.canOpenURL('instagram-stories://share'))) { setNoInstagram(true); return; }
      const path = await make(format, onProgress);
      if (!alive.current) return;
      if (format === 'video') await InstagramStoryShare.shareToStory(path);
      else await InstagramStoryShare.shareImageToStory(path);
    } catch (e) {
      console.warn('Board story share failed', e);
      if (alive.current) Alert.alert('인스타그램으로 보내지 못했어요', '저장한 뒤 직접 올려 주세요.');
    }
  });

  const word = format === 'video' ? '영상' : '사진';
  // 화면 너비를 꽉 채우고, 짧은 화면에서는 위아래 줄이 가려지지 않는 만큼만 키운다
  const width = Math.floor(Math.min(area.width, area.height * FRAME.width / FRAME.height));
  const flip = () => {
    const next = shown === 0 ? 1 : 0;
    setPage(next);
    pager.current?.scrollTo({ x: next * width, animated: true });
  };
  const making = busy && (busy.percent === null ? `${word} 만드는 중` : `${word} 만드는 중 ${busy.percent}%`);

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <ScreenHeader
        center={board ? <ExportFormatToggle value={format} onChange={(f) => { if (!working.current) setFormat(f); }} /> : undefined}
        right={posters.length > 1 ? (
          <Pressable onPress={flip} disabled={!!busy} hitSlop={12} accessibilityRole="switch" accessibilityLabel="빈 자리까지 담기"
            accessibilityState={{ checked: shown === 1, disabled: !!busy }} style={styles.dots}>
            {posters.map((_, i) => <View key={i} style={[styles.dot, i === shown && styles.dotOn]} />)}
          </Pressable>
        ) : undefined} />
      <View style={styles.area} onLayout={(e) => { const { width: w, height: h } = e.nativeEvent.layout; setArea({ width: w, height: h }); }}>
        {!board ? (
          error ? <><Text style={styles.sub}>{error}</Text><BigButton title="다시 시도" tone="text" onPress={() => { void reload(); }} /></>
            : <Loading label="러너리즈 불러오는 중" />
        ) : width > 0 && (
          <ScrollView ref={pager} horizontal pagingEnabled showsHorizontalScrollIndicator={false} scrollEnabled={posters.length > 1 && !busy}
            scrollEventThrottle={32} onScroll={(e) => setPage(e.nativeEvent.contentOffset.x > width / 2 ? 1 : 0)}
            style={{ width, height: posterHeight(width), flexGrow: 0, borderRadius: 16 }}>
            {/* 보이는 쪽만 움직인다. 만드는 동안에는 멈춰 기기를 영상에 쓴다 */}
            {posters.map((p, i) => (
              <BoardPoster key={i} tiles={p} width={width} token={token} playing={format === 'video' && i === shown && !busy} />
            ))}
          </ScrollView>
        )}
      </View>
      {tiles && (
        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12) }]} onLayout={(e) => setFooter(e.nativeEvent.layout.height)}>
          <View style={{ flex: 1 }}>
            <BigButton title={busy?.action === 'story' && making ? making : '인스타그램 스토리에 올리기'} busy={busy?.action === 'story'} disabled={busy?.action === 'save'}
              onPress={() => { void story(); }} />
          </View>
          <Pressable onPress={() => { void save(); }} disabled={!!busy} accessibilityRole="button"
            accessibilityLabel={busy?.action === 'save' && making ? making : `${word} 저장`} accessibilityState={{ disabled: !!busy, busy: busy?.action === 'save' }}
            style={({ pressed }) => [styles.save, (pressed || busy?.action === 'story') && { opacity: 0.4 }]}>
            {busy?.action !== 'save' ? <SymbolView name="square.and.arrow.down" size={21} tintColor={Colors.text} />
              : busy.percent === null ? <ActivityIndicator color={Colors.text} />
                : <Text maxFontSizeMultiplier={1.2} style={styles.percent}>{busy.percent}%</Text>}
          </Pressable>
        </View>
      )}
      <InstagramMissingSheet visible={noInstagram} description={`대신 ${word}을 저장해서 나중에 올려주세요.`} primaryLabel={`${word} 저장`}
        onPrimary={() => { setNoInstagram(false); void save(); }} onClose={() => setNoInstagram(false)} />
      <BottomToast toast={toast} onHide={(key) => setToast((now) => (now?.key === key ? null : now))} bottomOffset={footer - insets.bottom} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  area: { flex: 1, marginHorizontal: PAD, alignItems: 'center', justifyContent: 'center', gap: Spacing.sm },
  sub: { fontFamily: Fonts.sans, fontSize: 15, lineHeight: 21, color: Colors.textMuted },
  dots: { flexDirection: 'row', gap: 6, paddingVertical: 8 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: 'rgba(237,241,245,0.28)' },
  dotOn: { backgroundColor: Colors.text },
  footer: { flexDirection: 'row', gap: 10, paddingHorizontal: PAD, paddingTop: 12 },
  save: { width: 54, height: 54, borderRadius: 27, borderWidth: 1, borderColor: Colors.borderStrong, alignItems: 'center', justifyContent: 'center' },
  percent: { fontFamily: Fonts.sansBold, fontSize: 13, color: Colors.text },
});
