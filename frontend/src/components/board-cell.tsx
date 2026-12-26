import { memo, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors, Fonts } from '@/constants/theme';
import { apiBase } from '@/lib/account';
import { CELL_BASE } from '@/lib/cell-caption';
import { cheersOf } from '@/lib/cheer';
import { DEFAULT_STAT, FRAME, ROW_ASPECT, presetOf, type CellView } from '@/lib/drawing';
import { CellBackground } from './cell-background';
import { CellFace } from './cell-face';
import { CheerPill } from './cheers';

// FRD: docs/specs/frd/group-drawing.md §4 모인 화면, §7 내 러닝, §15 친구 러닝

export const cellHeight = (width: number) => width / ROW_ASPECT;
/** 숨긴 러닝은 낮은 자리로 둔다. */
export const HIDDEN_HEIGHT = 74;

/** 올린 러닝 하나를 이 크기에 꽉 채운다. */
export function RunFace({ cell, name, width, height, token, play, loop, mine, corner }: {
  cell: CellView; name: string; width: number; height: number; token: string | null; play: number | null; loop?: boolean; mine?: boolean; corner?: ReactNode;
}) {
  if (!cell.record) return null;
  const photo = cell.photoUrl && apiBase && token ? { uri: `${apiBase}${cell.photoUrl}`, headers: { Authorization: `Bearer ${token}` } } : null;
  return (
    <CellFace width={width} height={height} name={name} caption={cell.caption ?? ''} record={cell.record} preset={presetOf(cell.routeStyle)}
      routeScale={cell.routeScale ?? DEFAULT_STAT.routeScale} showTime={cell.showTime ?? DEFAULT_STAT.showTime} showPace={cell.showPace ?? DEFAULT_STAT.showPace}
      play={play} loop={loop} mine={mine} corner={corner}
      background={<CellBackground background={cell.background} photo={photo} crop={{ x: cell.cropX ?? 0.5, y: cell.cropY ?? 0.5 }}
        rect={{ x: 0, y: 0, width: FRAME.width, height: FRAME.width * height / width }} width={width} />} />
  );
}

type Props = { cell: CellView; width: number; token: string | null; /** 화면에 한 번이라도 들어왔는지. 그때 경로를 한 번 그린다 */ seen: boolean; onPress: (cell: CellView) => void };

export const BoardCell = memo(function BoardCell({ cell, width, token, seen, onPress }: Props) {
  if (cell.hidden || !cell.record) {
    return (
      <Pressable onPress={() => onPress(cell)} accessibilityRole="button" style={[styles.seat, { width, height: HIDDEN_HEIGHT }]}>
        <Text style={styles.sub}>숨긴 러닝</Text>
      </Pressable>
    );
  }
  const cheers = cheersOf(cell);
  const name = cell.mine ? '나' : cell.name ?? '';
  const read = [cell.mine ? '내 러닝' : `${name}의 러닝`, cell.caption, `${(cell.record.distanceMeters / 1000).toFixed(2)}km`, cheers.length > 0 && `응원 ${cheers.length}개`];
  return (
    <Pressable onPress={() => onPress(cell)} accessibilityRole="button" accessibilityLabel={read.filter(Boolean).join(', ')}
      style={{ width, height: cellHeight(width), borderRadius: 18, overflow: 'hidden', backgroundColor: Colors.bgCard }}>
      <RunFace cell={cell} name={name} mine={cell.mine} width={width} height={cellHeight(width)} token={token} play={seen ? 1 : null}
        corner={cheers.length > 0 ? <CheerPill cheers={cheers} unit={width / CELL_BASE} /> : undefined} />
    </Pressable>
  );
});

/** 아직 안 올린 자리. onPress가 있으면 내 자리다. */
export function Seat({ name, text, width, mine, onPress }: { name: string; text: string; width: number; mine?: boolean; onPress?: () => void }) {
  const style = [styles.seat, mine && styles.mySeat, { width, height: cellHeight(width) }];
  const label = `${name}, ${text}`;
  const words = (
    <>
      <Text numberOfLines={1} style={styles.name}>{name}</Text>
      <Text numberOfLines={1} style={[styles.sub, mine && { color: Colors.text }]}>{text}</Text>
    </>
  );
  // 누를 수 없는 자리를 버튼으로 두면 VoiceOver가 꺼진 버튼으로 읽는다
  if (!onPress) return <View accessible accessibilityLabel={label} style={style}>{words}</View>;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [style, pressed && { opacity: 0.7 }]}>
      {words}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  seat: {
    borderRadius: 18, borderWidth: 1.5, borderStyle: 'dashed', borderColor: 'rgba(237,241,245,0.35)',
    alignItems: 'center', justifyContent: 'center', gap: 3, paddingHorizontal: 20,
  },
  mySeat: { borderWidth: 2, borderColor: Colors.accent, backgroundColor: 'rgba(255,90,43,0.08)' },
  name: { fontFamily: Fonts.sansBold, fontSize: 17, lineHeight: 23, color: Colors.text },
  sub: { fontFamily: Fonts.sans, fontSize: 13.5, lineHeight: 19, color: Colors.textMuted },
});
