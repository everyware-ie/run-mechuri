import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { DRAWING_BACKGROUNDS } from '@/constants/drawing-backgrounds';
import { Colors, Fonts, Spacing } from '@/constants/theme';
import type { UploadRun } from '@/hooks/use-upload-runs';
import { CELL_PRESETS, PHOTO_BACKGROUND, QUAIL_PRESET, formatCellStats, type CellPreset, type DrawingPoint } from '@/lib/drawing';
import { agoText } from '@/lib/runaries';
import type { CellPhoto } from './cell-background';
import { CellRoute } from './cell-route';

// FRD: docs/specs/frd/group-drawing.md §5 칸 채우기. 고를 것을 탭으로 나누지 않고 모두 펼친다.

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <View style={{ gap: 8 }}><Text style={styles.label}>{title}</Text>{children}</View>;
}
/** 화면 양 끝까지 이어지는 옆으로 미는 한 줄 */
function Row({ children }: { children: ReactNode }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
      style={{ marginHorizontal: -Spacing.md }} contentContainerStyle={styles.row}>{children}</ScrollView>
  );
}

export function RunRow({ runs, selected, today, onSelect }: { runs: UploadRun[]; selected: string | null; today: string; onSelect: (key: string) => void }) {
  return (
    <Section title="러닝">
      <Row>
        {runs.map((run) => {
          const stats = formatCellStats(run.distanceMeters, run.durationSeconds);
          return (
            <Pressable key={run.key} onPress={() => onSelect(run.key)} accessibilityRole="radio" accessibilityState={{ selected: run.key === selected }}
              accessibilityLabel={`${stats.distance}, ${agoText(run.date, today)}, ${stats.time}`} style={[styles.run, run.key === selected && styles.on]}>
              <Text style={styles.distance}>{stats.distance}</Text>
              <Text style={styles.meta}>{agoText(run.date, today)} · {stats.time}</Text>
            </Pressable>
          );
        })}
      </Row>
    </Section>
  );
}

/** 처음 값인 해 질 녘 도로를 맨 앞에 둔다. 서버가 받는 값의 순서는 그대로다. */
const ORDER = [DRAWING_BACKGROUNDS[5], ...DRAWING_BACKGROUNDS.slice(0, 5)];
export const FIRST_BACKGROUND = ORDER[0].id;

export function BackgroundRow({ background, photo, onPhoto, onSelect }: {
  background: string; photo: CellPhoto | null; onPhoto: () => void; onSelect: (id: string) => void;
}) {
  const own = background === PHOTO_BACKGROUND;
  return (
    <Section title="배경">
      <Row>
        <Pressable onPress={onPhoto} accessibilityRole="button" accessibilityLabel="내 사진" accessibilityState={{ selected: own }}
          style={[styles.tile, own && styles.on]}>
          {photo && <Image source={photo} style={[StyleSheet.absoluteFill, { opacity: 0.6 }]} contentFit="cover" />}
          <Text style={styles.tileText}>내 사진</Text>
        </Pressable>
        {ORDER.map((bg) => (
          <Pressable key={bg.id} onPress={() => onSelect(bg.id)} accessibilityRole="button" accessibilityLabel={bg.label}
            accessibilityState={{ selected: background === bg.id }} style={[styles.tile, background === bg.id && styles.on]}>
            <Image source={bg.image} style={StyleSheet.absoluteFill} contentFit="cover" />
          </Pressable>
        ))}
      </Row>
    </Section>
  );
}

const ART = { width: 46, height: 44 };
/** 작은 그림에서도 입자와 발자국이 뭉치지 않게 하나씩 더 작게 그린다. */
const UNIT: Partial<Record<CellPreset, number>> = { 'spark-particles': 0.12, 'footprint-glow': 0.085, 'quail-runner': 0.12 };
/** 프리셋마다 고른 러닝의 경로로 그린 작은 그림을 보인다. 메추리는 찾은 사람에게만 있다. */
export function PresetRow({ preset, quail, points, distanceMeters, onSelect }: {
  preset: CellPreset; quail: boolean; points: DrawingPoint[] | null; distanceMeters: number; onSelect: (id: CellPreset) => void;
}) {
  const presets = quail || preset === QUAIL_PRESET.id ? [...CELL_PRESETS, QUAIL_PRESET] : CELL_PRESETS;
  return (
    <Section title="경로">
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {presets.map((p) => (
          <Pressable key={p.id} onPress={() => onSelect(p.id)} accessibilityRole="button" accessibilityLabel={`경로 ${p.label}`}
            accessibilityState={{ selected: p.id === preset }} style={[styles.preset, p.id === preset && styles.on]}>
            <View style={ART}>
              {points && <CellRoute points={points} distanceMeters={distanceMeters} preset={p.id} width={ART.width} height={ART.height} routeScale={0.76} unit={UNIT[p.id] ?? 0.17} />}
            </View>
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={styles.presetText}>{p.label}</Text>
          </Pressable>
        ))}
      </View>
    </Section>
  );
}

export function StatRow({ time, pace, onTime, onPace }: { time: boolean; pace: boolean; onTime: () => void; onPace: () => void }) {
  const chip = (title: string, on: boolean, onPress: () => void) => (
    <Pressable onPress={onPress} accessibilityRole="switch" accessibilityLabel={`${title} 보이기`} accessibilityState={{ checked: on }}
      hitSlop={6} style={[styles.chip, on && { backgroundColor: Colors.text }]}>
      <Text style={[styles.chipText, on && { color: Colors.bg }]}>{title}</Text>
    </Pressable>
  );
  return <Section title="숫자"><View style={{ flexDirection: 'row', gap: 7 }}>{chip('시간', time, onTime)}{chip('페이스', pace, onPace)}</View></Section>;
}

const styles = StyleSheet.create({
  label: { fontFamily: Fonts.sansBold, fontSize: 13, color: Colors.textMuted },
  row: { gap: 8, paddingHorizontal: Spacing.md },
  on: { borderColor: Colors.accent },
  run: { borderWidth: 1.5, borderColor: 'rgba(237,241,245,0.1)', backgroundColor: Colors.bgCard, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 8, gap: 2 },
  distance: { fontFamily: Fonts.sansBold, fontSize: 15, color: Colors.text },
  meta: { fontFamily: Fonts.sans, fontSize: 13, color: Colors.textMuted },
  tile: {
    width: 84, height: 58, borderRadius: 12, borderWidth: 2, borderColor: 'transparent', overflow: 'hidden', backgroundColor: Colors.bgCard,
    alignItems: 'center', justifyContent: 'center',
  },
  tileText: { fontFamily: Fonts.sansBold, fontSize: 13, color: Colors.text },
  preset: {
    flex: 1, height: 72, borderRadius: 12, borderWidth: 2, borderColor: 'transparent', overflow: 'hidden', backgroundColor: Colors.bgCard,
    alignItems: 'center', justifyContent: 'center', gap: 2,
  },
  presetText: { fontFamily: Fonts.sansBold, fontSize: 11.5, color: Colors.text },
  chip: { height: 32, borderRadius: 16, paddingHorizontal: 13, justifyContent: 'center', backgroundColor: 'rgba(237,241,245,0.08)' },
  chipText: { fontFamily: Fonts.sansBold, fontSize: 13, color: Colors.text },
});
