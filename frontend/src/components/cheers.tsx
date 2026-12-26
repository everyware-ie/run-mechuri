import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors, Fonts } from '@/constants/theme';
import { CHEERS, cheerLabel, cheererName } from '@/lib/cheer';
import type { Cheer, CheerKind } from '@/lib/drawing';

// FRD: docs/specs/frd/group-drawing.md §15 응원, §4 모인 화면 (채운 칸)
// 이름은 굵게, 응원은 얇게 쓴다. 개수는 순위나 합계로 보이지 않는다.

const SHOWN = 3;

/** 모인 화면의 칸 오른쪽 위. 가장 새것 하나와 나머지 수. unit은 칸 너비 358일 때 1이다. */
export function CheerPill({ cheers, unit }: { cheers: Cheer[]; unit: number }) {
  const [first, ...rest] = cheers;
  if (!first) return null;
  const pill = { borderRadius: 13 * unit, paddingHorizontal: 10 * unit, paddingVertical: 4.5 * unit };
  const size = { fontSize: 12.5 * unit, lineHeight: 17 * unit };
  return (
    <View style={[styles.row, { gap: 5 * unit }]}>
      <View style={[styles.row, styles.pill, pill, { gap: 5 * unit }]}>
        <Text numberOfLines={1} style={[styles.name, size, { maxWidth: 66 * unit }]}>{cheererName(first)}</Text>
        <Text style={[styles.pillText, size]}>{cheerLabel(first.kind)}</Text>
      </View>
      {rest.length > 0 && <View style={[styles.pill, pill]}><Text style={[styles.pillText, size]}>+{rest.length}</Text></View>}
    </View>
  );
}

/** 친구 러닝과 내 러닝의 그림 왼쪽 아래. 새것이 아래이고 셋까지 보인다. 누르면 모두 펼친다. */
export function CheerBubbles({ cheers }: { cheers: Cheer[] }) {
  const [open, setOpen] = useState(false);
  const hidden = open ? 0 : Math.max(0, cheers.length - SHOWN);
  const shown = cheers.slice(0, cheers.length - hidden).reverse();
  if (cheers.length === 0) return null;
  const read = cheers.map((c) => `${cheererName(c)} ${cheerLabel(c.kind)}`).join(', ');
  const list = (
    <>
      {hidden > 0 && <View style={styles.bubble}><Text style={styles.bubbleText}>외 {hidden}명</Text></View>}
      {shown.map((c) => (
        <View key={c.mine ? 'mine' : `${c.name}-${cheers.indexOf(c)}`} style={[styles.bubble, c.mine && styles.bubbleMine]}>
          <Text numberOfLines={1} style={styles.bubbleText}><Text style={styles.bubbleName}>{cheererName(c)}</Text>{'  '}{cheerLabel(c.kind)}</Text>
        </View>
      ))}
    </>
  );
  if (cheers.length <= SHOWN) return <View accessible accessibilityLabel={`응원 ${read}`} style={styles.bubbles}>{list}</View>;
  return (
    <Pressable onPress={() => setOpen((v) => !v)} accessibilityLabel={`응원 ${read}`} accessibilityRole="button"
      accessibilityState={{ expanded: open }} style={styles.bubbles}>
      {list}
    </Pressable>
  );
}

/** 친구 러닝 아래의 한 줄. 같은 것을 다시 누르면 취소된다. */
export function CheerButtons({ picked, onPress }: { picked: CheerKind | null; onPress: (kind: CheerKind) => void }) {
  return (
    <View style={styles.buttons}>
      {CHEERS.map(({ kind, label }) => {
        const on = picked === kind;
        return (
          <Pressable key={kind} onPress={() => onPress(kind)} accessibilityRole="button" accessibilityState={{ selected: on }}
            accessibilityHint={on ? '한 번 더 누르면 취소합니다' : undefined}
            style={({ pressed }) => [styles.button, on && styles.buttonOn, pressed && { opacity: 0.7 }]}>
            <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.3} style={[styles.buttonText, on && { color: '#FF8A65' }]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  pill: { backgroundColor: 'rgba(11,13,16,0.72)' },
  pillText: { fontFamily: Fonts.sans, color: 'rgba(255,255,255,0.86)' },
  name: { fontFamily: Fonts.sansBold, color: '#fff' },
  bubbles: { alignItems: 'flex-start', gap: 6 },
  bubble: {
    backgroundColor: 'rgba(11,13,16,0.5)', borderRadius: 16, paddingHorizontal: 13, paddingVertical: 6, borderWidth: 1.5, borderColor: 'transparent',
  },
  bubbleMine: { borderColor: Colors.accent },
  bubbleText: { fontFamily: Fonts.sans, fontSize: 13.5, lineHeight: 18, color: 'rgba(255,255,255,0.86)' },
  bubbleName: { fontFamily: Fonts.sansBold, fontSize: 14.5, color: '#fff' },
  buttons: { flexDirection: 'row', gap: 8 },
  button: {
    flex: 1, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8,
    backgroundColor: 'rgba(237,241,245,0.08)', borderWidth: 2, borderColor: 'transparent',
  },
  buttonOn: { backgroundColor: 'rgba(255,90,43,0.12)', borderColor: Colors.accent },
  buttonText: { fontFamily: Fonts.sansBold, fontSize: 15, color: Colors.text },
});
