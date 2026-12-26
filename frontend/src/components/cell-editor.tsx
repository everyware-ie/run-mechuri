import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { FadeOut } from 'react-native-reanimated';
import Svg, { Line } from 'react-native-svg';

import { Fonts } from '@/constants/theme';
import { CAPTION, CAPTION_SLACK, CELL_BASE, cleanCaption, textWidth } from '@/lib/cell-caption';
import {
  CARD_RECT, MAX_CAPTION, MAX_NAME, clampRouteScale, movedCrop, type CellPreset, type CellRecord,
} from '@/lib/drawing';
import { CellBackground, type CellPhoto } from './cell-background';
import { CellFace, NAME, SHADE, useCaptionLines } from './cell-face';

// FRD: docs/specs/frd/group-drawing.md §5 칸 채우기 (미리보기, 한 줄 글의 줄바꿈), §6 칸보다 큰 사진의 보일 부분

export type Typing = 'name' | 'caption' | null;
type Crop = { x: number; y: number };
type ExternalGesture = Parameters<ReturnType<typeof Gesture.Pan>['blocksExternalGesture']>[0];
const PLACEHOLDER = '한 줄 쓰기';
const HINT_MS = 2200;

type Props = {
  width: number;
  name: string;
  caption: string;
  record: CellRecord;
  preset: CellPreset;
  routeScale: number;
  showTime: boolean;
  showPace: boolean;
  background: string;
  photo: CellPhoto | null;
  crop: Crop;
  play: number;
  /** 값이 커질 때마다 `끌어서 위치 맞추기`를 잠깐 보인다 */
  hint: number;
  locked: boolean;
  /** 사진을 끄는 동안 뒤의 스크롤이 움직이지 않게 한다 */
  scroll: RefObject<unknown>;
  onName: (v: string) => void;
  onCaption: (v: string) => void;
  onCrop: (v: Crop) => void;
  onRouteScale: (v: number) => void;
  onTyping: (v: Typing) => void;
};

/** 칸과 같은 모양의 미리보기. 이름과 한 줄 글을 그 자리에서 쓰고, 한 손가락으로 사진을, 두 손가락으로 경로 크기를 맞춘다. */
export function CellEditor(p: Props) {
  const { width, crop, routeScale, onCrop, onRouteScale } = p;
  const height = width * CARD_RECT.height / CARD_RECT.width;
  const [photoSize, setPhotoSize] = useState<{ width: number; height: number } | null>(null);
  const startCrop = useRef(crop), startScale = useRef(routeScale);
  const movable = p.photo !== null && p.background === 'photo' && photoSize !== null;

  const pan = Gesture.Pan().runOnJS(true).maxPointers(1).enabled(movable && !p.locked).blocksExternalGesture(p.scroll as ExternalGesture)
    .onBegin(() => { startCrop.current = crop; })
    .onUpdate((e) => {
      if (!photoSize) return;
      const frame = CARD_RECT.width / width;
      onCrop(movedCrop(photoSize, CARD_RECT, startCrop.current, e.translationX * frame, e.translationY * frame));
    });
  const pinch = Gesture.Pinch().runOnJS(true).enabled(!p.locked)
    .onBegin(() => { startScale.current = routeScale; })
    .onUpdate((e) => onRouteScale(clampRouteScale(startScale.current * e.scale)));

  const move = (x: number, y: number) => { if (photoSize) onCrop(movedCrop(photoSize, CARD_RECT, crop, x * 60, y * 60)); };
  const actions: Record<string, () => void> = {
    increment: () => onRouteScale(clampRouteScale(routeScale + 0.05)),
    decrement: () => onRouteScale(clampRouteScale(routeScale - 0.05)),
    up: () => move(0, -1), down: () => move(0, 1), left: () => move(-1, 0), right: () => move(1, 0),
  };

  return (
    <GestureDetector gesture={Gesture.Simultaneous(pan, pinch)}>
      <View collapsable={false} style={{ width, height, borderRadius: 18, overflow: 'hidden' }}>
        <CellFace width={width} height={height} name={p.name} caption={p.caption} record={p.record} preset={p.preset}
          routeScale={routeScale} showTime={p.showTime} showPace={p.showPace} play={p.play}
          background={<CellBackground background={p.background} photo={p.photo} crop={crop} rect={CARD_RECT} width={width} onPhotoSize={setPhotoSize} />}
          head={<Head {...p} height={height} />} />
        <View pointerEvents="none" accessible accessibilityRole="adjustable" accessibilityLabel="경로 크기"
          accessibilityValue={{ text: `${Math.round(routeScale * 100)}%` }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' },
            ...(movable ? [{ name: 'up', label: '사진 위로' }, { name: 'down', label: '사진 아래로' }, { name: 'left', label: '사진 왼쪽으로' }, { name: 'right', label: '사진 오른쪽으로' }] : [])]}
          onAccessibilityAction={(e) => actions[e.nativeEvent.actionName]?.()}
          style={{ position: 'absolute', left: width * 0.35, top: height * 0.1, width: width * 0.3, height: height * 0.8 }} />
        {p.hint > 0 && movable && !p.locked && <Hint key={p.hint} />}
      </View>
    </GestureDetector>
  );
}

function Hint() {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setOn(false), HINT_MS);
    return () => clearTimeout(timer);
  }, []);
  if (!on) return null;
  return (
    <Animated.View exiting={FadeOut.duration(300)} pointerEvents="none" style={styles.hintRow}>
      <Text style={styles.hint}>끌어서 위치 맞추기</Text>
    </Animated.View>
  );
}

function Head({ width, height, name, caption, record, routeScale, locked, onName, onCaption, onTyping }: Props & { height: number }): ReactNode {
  const u = width / CELL_BASE;
  const input = useRef<TextInput>(null);
  const [typing, setTyping] = useState(false);
  const layout = useCaptionLines({ caption, points: record.points, routeScale, width, height });
  const lines = layout.lines.length > 0 ? layout.lines : [''];
  const shown = layout.lines.length > 0 ? layout.width : textWidth(PLACEHOLDER);
  const top = CAPTION.top * u, line = CAPTION.line * u;
  const text = [styles.caption, { fontSize: CAPTION.size * u, lineHeight: line }];
  const shade = { padding: SHADE * u, paddingTop: SHADE * u, margin: -SHADE * u };
  return (
    <View style={styles.fill} pointerEvents="box-none">
      <TextInput value={name} onChangeText={(v) => onName(v.slice(0, MAX_NAME))} maxLength={MAX_NAME} editable={!locked}
        placeholder="이름" placeholderTextColor="rgba(255,255,255,0.7)" accessibilityLabel="이름" returnKeyType="done" autoCorrect={false}
        onFocus={() => onTyping('name')} onBlur={() => onTyping(null)}
        style={[styles.name, { left: (CAPTION.left - SHADE) * u, top: (NAME.top - SHADE) * u, padding: SHADE * u, width: (200 + SHADE) * u, fontSize: NAME.size * u, height: (NAME.line + SHADE * 2) * u }]} />
      {/* 쓰는 동안만 입력 칸을 보인다. 평소에는 나눈 줄을 그대로 그려서 친구에게 보이는 모습과 한 글자도 다르지 않다 */}
      <TextInput ref={input} value={caption} onChangeText={(v) => onCaption(cleanCaption(v, MAX_CAPTION))} maxLength={MAX_CAPTION} editable={!locked}
        multiline scrollEnabled={false} submitBehavior="blurAndSubmit" returnKeyType="done" autoCorrect={false}
        lineBreakStrategyIOS={layout.cut ? 'none' : 'hangul-word'}
        placeholder={PLACEHOLDER} placeholderTextColor="rgba(255,255,255,0.7)" accessibilityLabel="한 줄 글"
        onFocus={() => { setTyping(true); onTyping('caption'); }} onBlur={() => { setTyping(false); onTyping(null); }}
        style={[text, {
          position: 'absolute', left: CAPTION.left * u, top, height: lines.length * line + 2,
          width: (lines.length > 1 ? layout.width + CAPTION_SLACK : Math.max(layout.room, shown + CAPTION_SLACK)) * u,
          // 색을 투명하게 하면 쓴 글이 투명한 채로 남는다
          opacity: typing ? 1 : 0,
        }]} />
      {!typing && (
        <Pressable disabled={locked} onPress={() => input.current?.focus()} accessibilityRole="button" accessibilityLabel={`한 줄 글, ${caption.trim() || PLACEHOLDER}`}
          style={{ position: 'absolute', left: 0, top: top - 2, paddingLeft: CAPTION.left * u, paddingTop: 2, paddingBottom: 14, minWidth: 110 * u }}>
          {caption.trim() ? lines.map((l, i) => <Text key={i} numberOfLines={1} style={[text, shade]}>{l}</Text>)
            : <Text style={[text, shade, { color: 'rgba(255,255,255,0.8)' }]}>{PLACEHOLDER}</Text>}
        </Pressable>
      )}
      <Svg pointerEvents="none" style={{ position: 'absolute', left: (CAPTION.left - 2) * u, top: top + lines.length * line + 2 }} width={(shown + 6) * u} height={2}>
        <Line x1={0} y1={1} x2={(shown + 6) * u} y2={1} stroke="rgba(255,255,255,0.65)" strokeWidth={1.5} strokeDasharray="4 3" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
  name: {
    position: 'absolute', color: '#fff', fontFamily: Fonts.sansBold, padding: 0,
    textShadowColor: 'rgba(0,0,0,0.6)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 6,
  },
  caption: {
    color: '#fff', fontFamily: Fonts.sans, padding: 0, paddingTop: 0,
    textShadowColor: 'rgba(0,0,0,0.6)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 6,
  },
  hintRow: { position: 'absolute', left: 0, right: 0, bottom: 11, alignItems: 'center' },
  hint: {
    color: '#fff', fontFamily: Fonts.sansBold, fontSize: 12.5, overflow: 'hidden', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 6,
    backgroundColor: 'rgba(11,13,16,0.74)',
  },
});
