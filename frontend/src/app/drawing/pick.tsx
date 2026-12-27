import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Keyboard, KeyboardAvoidingView, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { CellPhoto } from '@/components/cell-background';
import { CellEditor, type Typing } from '@/components/cell-editor';
import { BackgroundRow, FIRST_BACKGROUND, PresetRow, RunRow, StatRow } from '@/components/cell-options';
import { Loading } from '@/components/loading';
import { NoRuns } from '@/components/no-runs';
import { ScreenHeader } from '@/components/screen-header';
import { BigButton, CenterDialog, DialogText } from '@/components/sheet';
import { Colors, Fonts, Spacing } from '@/constants/theme';
import { useToday } from '@/hooks/use-on-show';
import { useRunShape, useUploadRuns, type UploadRun } from '@/hooks/use-upload-runs';
import { apiBase, fetchMe, getSavedToken } from '@/lib/account';
import { uploadCell } from '@/lib/cell-upload';
import { saveCachedBoard } from '@/lib/drawing-cache';
import {
  CLOSED_TEXT, DEFAULT_STAT, DrawingError, MAX_CAPTION, MAX_NAME, PHOTO_BACKGROUND, errorText, myCell, presetOf, type BoardView, type CellPreset, type CellView,
} from '@/lib/drawing';
import { quailUnlocked } from '@/lib/quail-discovery';
import { untilText } from '@/lib/runaries';

// FRD: docs/specs/frd/group-drawing.md §5 칸 채우기, §6 칸보다 큰 사진의 보일 부분, §7 칸 바꾸기와 빼기 (다시 꾸미기)

type Photo = CellPhoto & {
  /** 새로 고른 사진이면 참. 올려 둔 사진을 바꾸지 않았으면 다시 올리지 않는다 */
  fresh: boolean;
};
type Form = {
  name: string; caption: string; background: string; crop: { x: number; y: number };
  preset: CellPreset; routeScale: number; showTime: boolean; showPace: boolean;
};
const CENTER = { x: 0.5, y: 0.5 };

/** 처음 값. 이미 올렸으면 올려 둔 값을 모두 채운다. */
function formOf(board: BoardView): Form {
  const mine = myCell(board);
  return {
    name: mine?.name ?? '', caption: mine?.caption ?? '',
    background: mine?.background ?? FIRST_BACKGROUND,
    crop: mine?.cropX != null && mine.cropY != null ? { x: mine.cropX, y: mine.cropY } : CENTER,
    preset: presetOf(mine?.routeStyle), routeScale: mine?.routeScale ?? DEFAULT_STAT.routeScale,
    showTime: mine?.showTime ?? DEFAULT_STAT.showTime, showPace: mine?.showPace ?? DEFAULT_STAT.showPace,
  };
}

export default function PickScreen() {
  const { id, run } = useLocalSearchParams<{ id: string; run?: string }>();
  const { board, runs, error, reload } = useUploadRuns(id);
  const today = useToday();
  const insets = useSafeAreaInsets();
  const mine = board ? myCell(board) : null;
  const title = mine ? '다시 꾸미기' : '내 러닝 올리기';

  if (!board || !runs) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <ScreenHeader title={title} />
        <View style={styles.center}>
          {error ? <><Text style={styles.note}>{error}</Text><BigButton title="다시 시도" tone="text" onPress={() => void reload()} /></>
            : <Loading label="러닝 불러오는 중" />}
        </View>
      </View>
    );
  }
  if (runs.length === 0) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, 12) }]}>
        <ScreenHeader title={title} />
        <NoRuns endDate={board.endDate} today={today} />
      </View>
    );
  }
  return <Decorate board={board} runs={runs} firstRun={run} title={title} today={today} />;
}

function Decorate({ board, runs, firstRun, title, today }: { board: BoardView; runs: UploadRun[]; firstRun?: string; title: string; today: string }) {
  const { width: screenWidth } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  // 처음 연 때의 내 칸. 올리는 동안 기록을 다시 읽어도 바뀌지 않는다
  const [mine] = useState(() => myCell(board));
  const [form, setForm] = useState(() => formOf(board));
  const [photo, setPhoto] = useState<Photo | null>(null);
  // 처음에 골라진 것도 고른 것으로 둔다. 꾸미는 사이 새 러닝이 들어와도 바뀌지 않는다
  const [chosen, setChosen] = useState<string | null>(() => firstChoice(runs, firstRun, myCell(board)).key);
  const [play, setPlay] = useState(1);
  const [hint, setHint] = useState(0);
  const [quail, setQuail] = useState(false);
  const [typing, setTyping] = useState<Typing>(null);
  const [notice, setNotice] = useState('');
  /** saving이면 친구가 보는 모습을 바꾸는 중이라 취소할 수 없다 */
  const [upload, setUpload] = useState<{ ratio: number | null; saving?: boolean } | null>(null);
  const [failed, setFailed] = useState<{ text: string; again: boolean } | null>(null);
  const stop = useRef<AbortController | null>(null);

  const selected = runs.find((r) => r.key === chosen) ?? firstChoice(runs, firstRun, mine);
  const shape = useRunShape(selected);
  const set = (change: Partial<Form>) => setForm((f) => ({ ...f, ...change }));

  useEffect(() => {
    let alive = true;
    quailUnlocked().then((on) => { if (alive) setQuail(on); }).catch(() => {});
    void getSavedToken().then(async (token) => {
      if (!token) return;
      if (alive && mine?.photoUrl) setPhoto((p) => p ?? { uri: `${apiBase}${mine.photoUrl}`, headers: { Authorization: `Bearer ${token}` }, fresh: false });
      if (mine) return;
      const nickname = (await fetchMe(token))?.nickname;
      if (alive && nickname) setForm((f) => ({ ...f, name: f.name || nickname.slice(0, MAX_NAME) }));
    }).catch(() => {});
    return () => { alive = false; stop.current?.abort(); };
  }, [mine]);

  const pickPhoto = async () => {
    // 고른 사진이 있는데 다른 배경을 보고 있으면 그 사진으로 돌아간다. 한 번 더 누르면 다시 고른다
    if (photo && form.background !== PHOTO_BACKGROUND) return set({ background: PHOTO_BACKGROUND });
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
      const asset = result.canceled ? null : result.assets[0];
      if (!asset) return;
      // 서버로 올리는 크기를 줄인다. 긴 변이 1600px을 넘지 않는다
      const work = ImageManipulator.ImageManipulator.manipulate(asset.uri);
      if (Math.max(asset.width, asset.height) > 1600) work.resize(asset.width >= asset.height ? { width: 1600 } : { height: 1600 });
      const saved = await (await work.renderAsync()).saveAsync({ format: ImageManipulator.SaveFormat.JPEG, compress: 0.8 });
      setPhoto({ uri: saved.uri, fresh: true });
      set({ background: PHOTO_BACKGROUND, crop: CENTER });
      setHint((n) => n + 1);
      setNotice('');
    } catch {
      setNotice('사진을 불러오지 못했어요. 다른 사진을 골라 주세요');
    }
  };

  const submit = async () => {
    Keyboard.dismiss();
    setFailed(null);
    if (!shape.points || upload) return;
    const name = form.name.trim();
    if (!name) return setNotice('이름을 적어 주세요');
    const own = form.background === PHOTO_BACKGROUND;
    if (own && !photo) return setNotice('사진을 불러오지 못했어요. 다른 사진을 골라 주세요');
    setNotice('');
    const abort = new AbortController();
    stop.current = abort;
    const file = own && photo?.fresh ? photo.uri : null;
    setHint(0);
    setUpload({ ratio: null });
    try {
      const done = await uploadCell({
        id: board.id, photo: file, signal: abort.signal, onProgress: (ratio) => setUpload((u) => u && { ...u, ratio }),
        onSaving: () => setUpload((u) => u && { ...u, saving: true }),
        body: {
          name, caption: form.caption.trim(), background: form.background, ...(own ? { cropX: form.crop.x, cropY: form.crop.y } : {}),
          routeScale: form.routeScale, showTime: form.showTime, showPace: form.showPace, routeStyle: form.preset,
          record: { startedAt: selected.startedAt, durationSeconds: selected.durationSeconds, distanceMeters: selected.distanceMeters, points: shape.points },
        },
      });
      await saveCachedBoard(done);
      // 처음 올렸으면 모인 화면에서 알림을 받을지 묻는다(FRD §16)
      router.dismissTo({ pathname: '/drawing/[id]', params: { id: board.id, ...(mine ? {} : { uploaded: '1' }) } });
    } catch (e) {
      setUpload(null);
      if (abort.signal.aborted) return;
      // 서버가 거절한 것은 다시 눌러도 같다. 연결 문제만 다시 올리게 한다
      const refused = e instanceof DrawingError && e.status >= 400 && e.status < 500;
      if (e instanceof DrawingError && e.code === 'PHOTO_GONE') setPhoto(null);
      setFailed(refused ? { text: errorText(e), again: false } : { text: '연결을 확인해 주세요. 꾸민 것은 그대로 있어요.', again: true });
    }
  };

  const busy = upload !== null;
  const count = typing === 'name' ? [form.name.length, MAX_NAME] : [form.caption.length, MAX_CAPTION];
  return (
    <KeyboardAvoidingView behavior="padding" style={[styles.screen, { paddingTop: insets.top }]}>
      {/* 올리는 동안 밀어서 닫으면 올리다 만 것이 된다. 취소 버튼으로만 멈춘다 */}
      <Stack.Screen options={{ gestureEnabled: !busy }} />
      <ScreenHeader title={title} onBack={busy ? null : undefined} />
      <ScrollView ref={scroll} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View>
          <CellEditor width={screenWidth - Spacing.md * 2} scroll={scroll} locked={busy} play={shape.points ? play : 0} hint={hint}
            name={form.name} caption={form.caption} preset={form.preset} routeScale={form.routeScale} showTime={form.showTime} showPace={form.showPace}
            background={form.background} photo={photo} crop={form.crop}
            record={{ startedAt: selected.startedAt, durationSeconds: selected.durationSeconds, distanceMeters: selected.distanceMeters, points: shape.points ?? NO_POINTS }}
            onName={(name) => { set({ name }); setNotice(''); }} onCaption={(caption) => set({ caption })}
            onCrop={(crop) => set({ crop })} onRouteScale={(routeScale) => set({ routeScale })}
            onTyping={(v) => { setTyping(v); if (v) scroll.current?.scrollTo({ y: 0, animated: true }); }} />
          {shape.failed && (
            <Pressable onPress={shape.retry} accessibilityRole="button" style={styles.retry}>
              <Text style={styles.retryText}>경로를 불러오지 못했어요 · 다시 시도</Text>
            </Pressable>
          )}
        </View>
        <View pointerEvents={busy ? 'none' : 'auto'} style={[{ gap: 15 }, busy && { opacity: 0.4 }]}>
          <RunRow runs={runs} selected={selected.key} today={today} onSelect={(key) => { setChosen(key); setPlay((n) => n + 1); }} />
          <BackgroundRow background={form.background} photo={photo} onPhoto={() => void pickPhoto()} onSelect={(background) => set({ background })} />
          <PresetRow preset={form.preset} quail={quail} points={shape.points} distanceMeters={selected.distanceMeters}
            onSelect={(preset) => { set({ preset }); setPlay((n) => n + 1); }} />
          <StatRow time={form.showTime} pace={form.showPace} onTime={() => set({ showTime: !form.showTime })} onPace={() => set({ showPace: !form.showPace })} />
        </View>
      </ScrollView>
      {typing ? (
        <View style={styles.typing}>
          <Text style={styles.count} accessibilityLabel={`${count[1]}자 중 ${count[0]}자`}>{count[0]} / {count[1]}</Text>
          <Pressable onPress={() => Keyboard.dismiss()} accessibilityRole="button" hitSlop={12}><Text style={styles.doneText}>완료</Text></Pressable>
        </View>
      ) : (
        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          {notice ? <Text accessibilityRole="alert" style={[styles.note, { color: Colors.accent }]}>{notice}</Text>
            : <Text style={styles.note}>{busy ? '다 올릴 때까지 닫지 말아 주세요'
              // 꾸미는 사이 자정이 지났다
              : board.endDate < today ? CLOSED_TEXT
              : form.background === PHOTO_BACKGROUND ? '사진은 Runary 서버에 저장되고 함께하는 친구에게 보여요'
              : `${untilText(board.endDate, today)} 수정 가능`}</Text>}
          {upload ? (
            <>
              <UploadBar ratio={upload.ratio} />
              <BigButton title="올리기 취소" tone="text" disabled={upload.saving} onPress={() => stop.current?.abort()} />
            </>
          ) : <BigButton title="올리기" disabled={!shape.points} onPress={() => void submit()} />}
        </View>
      )}
      <CenterDialog visible={failed !== null} onClose={() => setFailed(null)} title="올리지 못했어요">
        <DialogText>{failed?.text}</DialogText>
        {failed?.again && <BigButton title="다시 올리기" onPress={() => void submit()} />}
        <BigButton title={failed?.again ? '나중에' : '닫기'} tone="text" onPress={() => setFailed(null)} />
      </CenterDialog>
    </KeyboardAvoidingView>
  );
}
const NO_POINTS: never[] = [];

/** 처음에 골라 둘 러닝: 러닝 기록에서 넘어온 것, 이미 올린 것, 가장 최근 것 */
const firstChoice = (runs: UploadRun[], firstRun: string | undefined, mine: CellView | null) =>
  runs.find((r) => r.key === firstRun) ?? runs.find((r) => r.startedAt === mine?.record?.startedAt) ?? runs[0];

/** 사진은 올린 만큼 차오른다. 아직 얼마나 올렸는지 모르거나 사진이 없으면 숫자를 보이지 않는다. */
function UploadBar({ ratio }: { ratio: number | null }) {
  // 다 보냈어도 서버가 받았다고 답해야 끝난다. 작은 사진은 한 번에 보내져서 100%가 멈춰 보인다
  const percent = ratio === null ? null : Math.min(99, Math.round(ratio * 100));
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel="올리는 중" accessibilityValue={percent === null ? undefined : { min: 0, max: 100, now: percent }}
      style={styles.bar}>
      <View style={[styles.barFill, { width: `${percent ?? 0}%` }]} />
      <Text style={styles.barText}>{percent === null ? '올리는 중' : `올리는 중 ${percent}%`}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, paddingHorizontal: Spacing.lg },
  body: { paddingHorizontal: Spacing.md, paddingBottom: Spacing.md, gap: 15 },
  note: { fontFamily: Fonts.sans, fontSize: 13, lineHeight: 18, color: Colors.textMuted, textAlign: 'center' },
  footer: { paddingHorizontal: Spacing.md, paddingTop: Spacing.sm, gap: 10 },
  typing: { height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.md, borderTopWidth: 1, borderTopColor: Colors.border },
  count: { fontFamily: Fonts.sans, fontSize: 14, color: Colors.textMuted, fontVariant: ['tabular-nums'] },
  doneText: { fontFamily: Fonts.sansBold, fontSize: 16, color: Colors.accent },
  retry: { position: 'absolute', left: 0, right: 0, bottom: 14, alignItems: 'center' },
  retryText: { fontFamily: Fonts.sansBold, fontSize: 13, color: Colors.text },
  bar: { height: 54, borderRadius: 27, overflow: 'hidden', backgroundColor: 'rgba(255,90,43,0.22)', alignItems: 'center', justifyContent: 'center' },
  barFill: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: Colors.accent },
  barText: { fontFamily: Fonts.sansBold, fontSize: 16, color: Colors.text },
});
