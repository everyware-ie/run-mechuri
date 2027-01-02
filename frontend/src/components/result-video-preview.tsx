import { useEvent } from 'expo';
import * as FileSystem from 'expo-file-system/legacy';
import { useFocusEffect } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useVideoPlayer, VideoView, type VideoPlayer } from 'expo-video';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, AppState, Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors, FontSize, Fonts, Radius } from '@/constants/theme';
import { Slider } from '@/components/slider';
import { CANVAS_HEIGHT, CANVAS_WIDTH } from '@/lib/route-projection';

type Size = { width: number; height: number };
type Area = Size & { x: number; y: number };
type Props = {
  uri: string;
  /** 사진을 고르면 영상을 멈추고 재생 줄을 감춘다. 줄의 높이는 그대로라 미리보기 크기가 변하지 않는다 */
  photo?: boolean;
  /** 좌우에 남는 자리까지 채우는 흐린 배경 */
  backdrop?: ReactNode;
  /** 미리보기 위에 잠깐 얹는 안내 */
  overlay?: ReactNode;
  /** 거리와 날짜 */
  meta?: ReactNode;
  /** 멈춰 있을 때 보이는 완성 장면. 9:16으로 정해진 크기를 받는다 */
  children: (size: Size) => ReactNode;
};

/** 남는 높이를 다 쓰면서 9:16을 지키는 크기 */
export function canvasFit({ width, height }: Size): Size {
  const w = Math.floor(Math.min(width, height * CANVAS_WIDTH / CANVAS_HEIGHT));
  return { width: w, height: Math.round(w * CANVAS_HEIGHT / CANVAS_WIDTH) };
}

/** 홈 FRD §2-2: 미리보기를 가장 크게 두고 그 아래 한 줄에서 재생한다. 편집 사본은 건드리지 않는다. */
export function ResultVideoPreview({ uri, photo = false, backdrop, overlay, meta, children }: Props) {
  const [visible, setVisible] = useState(false);
  const [checking, setChecking] = useState(false);
  const [area, setArea] = useState<Area>({ x: 0, y: 0, width: 0, height: 0 });
  const request = useRef(0);
  const opening = useRef(false);

  useFocusEffect(useCallback(() => () => {
    request.current++;
    opening.current = false;
    setChecking(false);
    setVisible(false);
  }, []));
  // 사진으로 바꾸면 영상을 닫는다. 영상으로 돌아와도 저절로 재생하지 않는다
  const [wasPhoto, setWasPhoto] = useState(photo);
  if (photo !== wasPhoto) {
    setWasPhoto(photo);
    setVisible(false);
    setChecking(false);
  }
  useEffect(() => () => { request.current++; opening.current = false; }, [photo]);

  async function open() {
    if (opening.current) return;
    opening.current = true;
    setChecking(true);
    const token = ++request.current;
    try {
      const file = await FileSystem.getInfoAsync(uri);
      if (token !== request.current || AppState.currentState !== 'active') return;
      if (!file.exists || file.isDirectory) {
        Alert.alert('영상을 찾을 수 없어요', '편집에서 영상을 새로 만들 수 있어요. 저장된 편집 내용은 그대로 남아 있어요.');
        return;
      }
      setVisible(true);
    } catch {
      if (token === request.current) Alert.alert('영상을 열지 못했어요', '잠시 후 재생 버튼을 다시 눌러 주세요.');
    } finally {
      if (token === request.current) { opening.current = false; setChecking(false); }
    }
  }

  const size = canvasFit(area);
  return (
    <View style={styles.body}>
      <View style={styles.stage} onLayout={(e) => { const { x, y, width, height } = e.nativeEvent.layout; setArea({ x, y, width, height }); }}>
        {backdrop}
        {size.width > 0 && <View style={size}>{children(size)}</View>}
        {overlay}
      </View>
      {visible && !photo ? <ResultVideoPlayer uri={uri} area={area} meta={meta} onClose={() => setVisible(false)} />
        : <PlaybackRow meta={meta} hidden={photo} onToggle={open} busy={checking} />}
    </View>
  );
}

/** 누른 뒤에만 만든다. 완성 장면 위에 겹쳐 그려서, 영상이 준비되기 전에도 까맣게 깜빡이지 않는다. */
function ResultVideoPlayer({ uri, area, meta, onClose }: { uri: string; area: Area; meta?: ReactNode; onClose: () => void }) {
  const player = useVideoPlayer(uri, p => {
    p.muted = true;
    p.audioMixingMode = 'mixWithOthers';
    p.loop = false;
    p.staysActiveInBackground = false;
    p.timeUpdateEventInterval = 0.25;
    p.play();
  });
  const { status } = useEvent(player, 'statusChange', { status: player.status });
  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });
  const { currentTime } = useEvent(player, 'timeUpdate', {
    currentTime: player.currentTime, currentLiveTimestamp: null, currentOffsetFromLive: null, bufferedPosition: 0,
  });
  const resumeAfterSeek = useRef(false);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') { resumeAfterSeek.current = false; player.pause(); }
    });
    // 플레이어 해제는 useVideoPlayer가 맡는다. 해제 후 pause를 호출하지 않는다.
    return () => subscription.remove();
  }, [player]);

  const duration = Number.isFinite(player.duration) ? Math.max(0, player.duration) : 0;
  const failed = status === 'error';
  const loading = status === 'loading' || status === 'idle';
  return (
    <>
      <View pointerEvents="none" style={[styles.videoArea, { left: area.x, top: area.y, width: area.width, height: area.height }]}>
        {failed ? (
          <View style={styles.message}>
            <Text style={styles.notice}>영상을 재생하지 못했어요.</Text>
            <Text style={styles.notice}>재생 버튼을 다시 누르거나, 편집에서 영상을 새로 만들어 주세요.</Text>
          </View>
        ) : (
          <View style={canvasFit(area)}>
            <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="contain" nativeControls={false}
              fullscreenOptions={{ enable: false }} allowsPictureInPicture={false} allowsVideoFrameAnalysis={false} pointerEvents="none" />
            {loading && <View style={styles.loading}><ActivityIndicator color={Colors.text} accessibilityLabel="영상 불러오는 중" /></View>}
          </View>
        )}
      </View>
      <PlaybackRow meta={meta} currentTime={currentTime} duration={failed ? 0 : duration} playing={isPlaying} busy={loading}
        onSeekStart={() => { resumeAfterSeek.current = player.playing; player.pause(); }}
        onSeek={fraction => seekTo(player, fraction * duration)}
        onSeekEnd={fraction => {
          seekTo(player, fraction * duration);
          if (resumeAfterSeek.current && AppState.currentState === 'active') player.play();
          resumeAfterSeek.current = false;
        }}
        onToggle={() => {
          // 재생하지 못한 영상은 닫는다. 다시 누르면 파일부터 다시 확인한다
          if (failed) onClose();
          else if (player.playing) player.pause();
          else if (duration > 0 && player.currentTime >= duration - 0.1) player.replay();
          else player.play();
        }} />
    </>
  );
}

/** Expo의 네이티브 플레이어는 currentTime 설정으로 절대 위치를 탐색한다. */
function seekTo(player: VideoPlayer, seconds: number) {
  player.currentTime = seconds;
}

function clock(seconds: number) {
  const value = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  return `${Math.floor(value / 60)}:${(value % 60).toString().padStart(2, '0')}`;
}

function PlaybackRow({ meta, hidden = false, currentTime = 0, duration = 0, playing = false, busy = false, onToggle, onSeekStart, onSeek, onSeekEnd }: {
  meta?: ReactNode; hidden?: boolean;
  currentTime?: number; duration?: number; playing?: boolean; busy?: boolean;
  onToggle: () => void;
  onSeekStart?: () => void; onSeek?: (fraction: number) => void; onSeekEnd?: (fraction: number) => void;
}) {
  const progress = duration > 0 ? Math.max(0, Math.min(1, currentTime / duration)) : 0;
  return (
    <View style={styles.row}>
      {!hidden && (
        <Pressable onPress={onToggle} disabled={busy} style={({ pressed }) => [styles.play, pressed && { opacity: 0.6 }]}
          accessibilityRole="button" accessibilityLabel={playing ? '영상 일시정지' : '영상 재생'} accessibilityState={{ busy, disabled: busy }}>
          {busy ? <ActivityIndicator color={Colors.text} /> : <SymbolView name={playing ? 'pause.fill' : 'play.fill'} size={20} tintColor={Colors.text} />}
        </Pressable>
      )}
      <View style={styles.info}>
        <View style={styles.texts}>
          <View style={styles.meta}>{meta}</View>
          {!hidden && duration > 0 && <Text style={styles.time}>{clock(currentTime)} / {clock(duration)}</Text>}
        </View>
        {!hidden && (
          <View style={styles.seek}>
            {duration > 0 && onSeek ? <Slider value={progress * 100} tapToSeek tint={Colors.text}
              accessibilityLabel="영상 재생 위치" onSlidingStart={onSeekStart}
              onChange={value => onSeek(value / 100)} onSlidingComplete={value => onSeekEnd?.(value / 100)} />
            : <View style={styles.bar} accessibilityRole="progressbar" accessibilityLabel="영상 재생 진행률"
              accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }} />}
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, gap: 11 },
  stage: { flex: 1, minHeight: 0, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderRadius: Radius.card, backgroundColor: Colors.bgCard },
  videoArea: { position: 'absolute', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderRadius: Radius.card },
  loading: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  message: { ...StyleSheet.absoluteFill, justifyContent: 'center', padding: 24, gap: 12, backgroundColor: 'rgba(11,13,16,0.8)' },
  notice: { fontFamily: Fonts.sans, fontSize: FontSize.note, lineHeight: 20, color: Colors.text, textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 48 },
  play: { width: 48, height: 48, borderRadius: 24, backgroundColor: Colors.bgRaised, alignItems: 'center', justifyContent: 'center' },
  info: { flex: 1 },
  texts: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 },
  meta: { flex: 1, minWidth: 0 },
  time: { fontFamily: Fonts.sans, fontSize: FontSize.note, color: Colors.textMuted, fontVariant: ['tabular-nums'] },
  // 재생바는 얇게 보이고, 누르는 자리(32)는 위아래로 넘친다
  seek: { height: 20, justifyContent: 'center' },
  bar: { height: 4, borderRadius: 2, backgroundColor: Colors.border },
});
