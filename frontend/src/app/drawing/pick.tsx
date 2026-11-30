import { Image } from 'expo-image';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View, useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { StatBar, StatBlock } from '@/components/drawing-stat';
import { ScreenHeader } from '@/components/screen-header';
import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import { DEFAULT_BACKGROUNDS } from '@/constants/default-backgrounds';
import { fetchMe, getSavedToken } from '@/lib/account';
import {
  DEFAULT_STAT, FRAME, MAX_NAME, PHOTO_BACKGROUND, STAT_SIZES, STAT_STYLES, cellRects, errorText, fillCell, formatCellStats, isThisWeek, thinPoints,
  uploadCellPhoto, visibleRegion, type Layout,
} from '@/lib/drawing';
import { mergeRunRecords, runaryRecord, runaryRecordID, runaryTrack } from '@/lib/runary-records';
import { Tracking, trackingEnabled } from '../../../modules/run-tracking/src/RunTracking';
import HealthKitBridge from '../../../modules/health-kit-bridge/src/HealthKitBridgeModule';
import type { RunRecord, Track } from '../../../modules/health-kit-bridge/src/HealthKitBridge.types';

// FRD: docs/specs/frd/group-drawing.md §5 칸 채우기, §6 칸보다 큰 사진의 보일 부분
// 기록 목록은 이번 주(일~토)에 시작한 기록 중 경로가 있는 것만 보인다(기록 선택 FRD §2-2).

type Photo = { uri: string; width: number; height: number };

export default function PickScreen() {
  const { id, slot, layout } = useLocalSearchParams<{ id: string; slot: string; layout?: Layout }>();
  const slotNo = Number(slot);
  const { width: screenWidth } = useWindowDimensions();
  const [runs, setRuns] = useState<RunRecord[] | null>(null);
  const [selected, setSelected] = useState<RunRecord | null>(null);
  const [name, setName] = useState('');
  const [background, setBackground] = useState<string>('default-1');
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [crop, setCrop] = useState({ x: 0.5, y: 0.5 });
  const [stat, setStat] = useState(DEFAULT_STAT);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // 칸은 올렸는데 사진만 실패했을 때 다시 시도하면 사진만 올린다
  const [cellSaved, setCellSaved] = useState(false);

  useFocusEffect(useCallback(() => {
    let alive = true;
    (async () => {
      const own = trackingEnabled && Tracking?.editorRoutes === true
        ? (await Tracking.records()).records.filter((r) => r.status === 'completed').map(runaryRecord) : [];
      let health: RunRecord[] = [];
      try {
        if (await HealthKitBridge.requestAuthorization()) health = await HealthKitBridge.getOutdoorRuns();
      } catch { /* 건강 앱을 못 읽어도 Runary 기록은 보인다 */ }
      if (alive) setRuns(mergeRunRecords(health, own).filter((r) => r.hasRoute && isThisWeek(r.date)));
    })().catch(() => { if (alive) setRuns([]); });
    getSavedToken().then((t: string | null) => (t ? fetchMe(t) : null)).then((me: { nickname: string | null } | null) => {
      if (alive && me?.nickname) setName((n) => n || me.nickname!.slice(0, MAX_NAME));
    }).catch(() => {});
    return () => { alive = false; };
  }, []));

  const pickPhoto = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    if (result.canceled || !result.assets[0]) return;
    // 서버로 올리는 크기를 줄인다. 긴 변이 1600px을 넘지 않는다
    const asset = result.assets[0];
    const long = Math.max(asset.width, asset.height);
    const ctx = ImageManipulator.ImageManipulator.manipulate(asset.uri);
    if (long > 1600) ctx.resize(asset.width >= asset.height ? { width: 1600 } : { height: 1600 });
    const saved = await (await ctx.renderAsync()).saveAsync({ format: ImageManipulator.SaveFormat.JPEG, compress: 0.8 });
    setPhoto({ uri: saved.uri, width: saved.width, height: saved.height });
    setBackground(PHOTO_BACKGROUND);
    setCrop({ x: 0.5, y: 0.5 });
  };

  const track = async (run: RunRecord): Promise<Track> => {
    const localID = runaryRecordID(run.id);
    if (localID !== null) return runaryTrack(await Tracking!.detail(localID)).track;
    return HealthKitBridge.getRoute(run.id);
  };

  const submit = async () => {
    if (!selected || busy) return;
    const trimmed = name.trim();
    if (!trimmed) { setError('칸에 보일 이름을 적어 주세요'); return; }
    if (background === PHOTO_BACKGROUND && !photo) { setError('사진을 골라 주세요'); return; }
    setBusy(true); setError('');
    try {
      if (!cellSaved) {
        const t = await track(selected);
        const points = thinPoints(t.coordinates.map((c) => ({ latitude: c.latitude, longitude: c.longitude })));
        await fillCell(id, slotNo, {
          name: trimmed, background, ...stat,
          ...(background === PHOTO_BACKGROUND ? { cropX: crop.x, cropY: crop.y } : {}),
          record: {
            startedAt: Math.floor(Date.parse(selected.date) / 1000), durationSeconds: selected.durationSeconds,
            distanceMeters: selected.distanceMeters, points,
          },
        });
        setCellSaved(true);
      }
      if (background === PHOTO_BACKGROUND && photo) await uploadCellPhoto(id, slotNo, photo.uri);
      router.back();
    } catch (e) {
      setError(cellSaved || background === PHOTO_BACKGROUND ? `올리지 못했어요. ${errorText(e)}` : errorText(e));
      setBusy(false);
    }
  };

  const confirmCancel = () => router.back();
  const previewWidth = screenWidth - Spacing.md * 2;
  const previewBox = 180;
  const window = photo && layout
    ? visibleRegion(photo, cellRects(layout)[slotNo] ?? cellRects('GRID_2X2')[0], crop.x, crop.y) : null;

  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader title="내 칸 채우기" onBack={confirmCancel} />
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Text style={styles.label}>이번 주 기록</Text>
        {runs === null ? <ActivityIndicator color={Colors.text} /> : runs.length === 0 ? (
          <Text style={styles.empty}>이번 주에 뛴 경로 기록이 없어요</Text>
        ) : runs.map((run) => {
          const stats = formatCellStats(run.distanceMeters, run.durationSeconds);
          const on = selected?.id === run.id;
          return (
            <Pressable key={run.id} onPress={() => setSelected(run)} accessibilityRole="radio" accessibilityState={{ selected: on }}
              style={[styles.run, on && styles.runOn]}>
              <View style={{ flex: 1 }}>
                <Text style={styles.runTitle}>{new Date(run.date).getMonth() + 1}월 {new Date(run.date).getDate()}일 · {stats.distance}</Text>
                <Text style={styles.runMeta}>{stats.time}</Text>
              </View>
              <Text style={styles.chip}>{run.source === 'runary' ? 'Runary' : '건강 앱'}</Text>
            </Pressable>
          );
        })}

        <Text style={styles.label}>칸에 보일 이름</Text>
        <TextInput value={name} onChangeText={(v) => setName(v.slice(0, MAX_NAME))} placeholder="이름" maxLength={MAX_NAME}
          placeholderTextColor={Colors.textMuted} style={styles.input} />

        <Text style={styles.label}>러닝 데이터</Text>
        <Text style={styles.note}>이름과 거리는 항상 보여요. 시간과 페이스는 켜고 끌 수 있어요.</Text>
        <View style={styles.chips}>
          {STAT_STYLES.map((o) => (
            <Pressable key={o.id} onPress={() => setStat((v) => ({ ...v, statStyle: o.id }))} accessibilityRole="radio"
              accessibilityState={{ selected: stat.statStyle === o.id }}
              style={[styles.chipButton, stat.statStyle === o.id && styles.chipButtonOn]}>
              <Text style={[styles.chipLabel, stat.statStyle === o.id && { color: Colors.text }]}>{o.name}</Text>
            </Pressable>
          ))}
        </View>
        <View style={styles.chips}>
          {STAT_SIZES.map((o) => (
            <Pressable key={o.id} onPress={() => setStat((v) => ({ ...v, statSize: o.id }))} accessibilityRole="radio"
              accessibilityState={{ selected: stat.statSize === o.id }}
              style={[styles.chipButton, stat.statSize === o.id && styles.chipButtonOn]}>
              <Text style={[styles.chipLabel, stat.statSize === o.id && { color: Colors.text }]}>{o.name}</Text>
            </Pressable>
          ))}
        </View>
        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>시간</Text>
          <Switch value={stat.showTime} onValueChange={(v) => setStat((s) => ({ ...s, showTime: v }))} trackColor={{ true: Colors.accent }} />
        </View>
        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>페이스</Text>
          <Switch value={stat.showPace} onValueChange={(v) => setStat((s) => ({ ...s, showPace: v }))} trackColor={{ true: Colors.accent }} />
        </View>
        {selected && (
          <View style={styles.statPreview}>
            <StatBlock {...stat} name={name.trim() || '이름'} width={previewBox}
              record={{ startedAt: 0, durationSeconds: selected.durationSeconds, distanceMeters: selected.distanceMeters, points: [] }} />
            {stat.statStyle === 'BAR' && <StatBar {...stat} name={name.trim() || '이름'} width={previewBox}
              record={{ startedAt: 0, durationSeconds: selected.durationSeconds, distanceMeters: selected.distanceMeters, points: [] }} />}
          </View>
        )}

        <Text style={styles.label}>배경</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.sm }}>
          <Pressable onPress={pickPhoto} style={[styles.tile, background === PHOTO_BACKGROUND && styles.tileOn]}
            accessibilityRole="button" accessibilityLabel="내 사진">
            {photo ? <Image source={{ uri: photo.uri }} style={styles.tileImage} contentFit="cover" />
              : <Text style={styles.tileText}>내 사진</Text>}
          </Pressable>
          {DEFAULT_BACKGROUNDS.map((bg, i) => {
            const value = `default-${i + 1}`;
            return (
              <Pressable key={value} onPress={() => setBackground(value)} accessibilityRole="button" accessibilityLabel={bg.label}
                style={[styles.tile, background === value && styles.tileOn]}>
                <Image source={bg.source} style={styles.tileImage} contentFit="cover" />
              </Pressable>
            );
          })}
        </ScrollView>

        {background === PHOTO_BACKGROUND && photo && (
          <>
            <Text style={styles.label}>보일 부분 고르기</Text>
            <Text style={styles.note}>사진을 눌러 칸에 보일 중심을 정해요. 같은 선택이 두 배치에 모두 쓰여요.</Text>
            <Pressable
              onPress={(e) => setCrop({
                x: Math.max(0, Math.min(1, e.nativeEvent.locationX / previewWidth)),
                y: Math.max(0, Math.min(1, e.nativeEvent.locationY / (previewWidth * photo.height / photo.width))),
              })}
              style={{ width: previewWidth, height: previewWidth * photo.height / photo.width }}>
              <Image source={{ uri: photo.uri }} style={StyleSheet.absoluteFill} contentFit="fill" />
              {window && (
                <View pointerEvents="none" style={{
                  position: 'absolute', borderWidth: 2, borderColor: Colors.accent,
                  left: (window.x / photo.width) * previewWidth, top: (window.y / photo.height) * (previewWidth * photo.height / photo.width),
                  width: (window.width / photo.width) * previewWidth, height: (window.height / photo.height) * (previewWidth * photo.height / photo.width),
                }} />
              )}
              <View pointerEvents="none" style={[styles.dot, { left: crop.x * previewWidth - 6, top: crop.y * previewWidth * photo.height / photo.width - 6 }]} />
            </Pressable>
            <Text style={styles.note}>{FRAME.width}×{FRAME.height} 틀에서 이 칸이 보이는 범위가 주황 테두리예요.</Text>
          </>
        )}
        {!!error && <Text style={styles.error}>{error}</Text>}
        <Text style={styles.note}>4칸이 다 차면 기록과 배경을 바꿀 수 없어요. 갤러리 사진은 서버에 올라가고 같은 판에 참여한 사람의 폰에서 보여요.</Text>
      </ScrollView>
      <View style={styles.footer}>
        <Pressable disabled={!selected || busy} onPress={submit} accessibilityRole="button"
          style={[styles.cta, (!selected || busy) && { opacity: 0.4 }]}>
          {busy ? <ActivityIndicator color={Colors.accentText} /> : <Text style={styles.ctaText}>이 기록 올리기</Text>}
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.bg },
  body: { padding: Spacing.md, gap: Spacing.sm, paddingBottom: Spacing.xl },
  label: { fontFamily: Fonts.sansBold, fontSize: 13, color: Colors.textMuted, marginTop: Spacing.md },
  empty: { fontFamily: Fonts.sans, fontSize: 14, color: Colors.textMuted },
  run: { flexDirection: 'row', alignItems: 'center', padding: Spacing.md, borderRadius: Radius.card, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.bgCard },
  runOn: { borderColor: Colors.accent },
  runTitle: { fontFamily: Fonts.sansBold, fontSize: 15, color: Colors.text },
  runMeta: { fontFamily: Fonts.mono, fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  chip: { fontFamily: Fonts.sans, fontSize: 11, color: Colors.textMuted, borderWidth: 1, borderColor: Colors.border, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 },
  input: { height: 48, borderRadius: Radius.chip, borderWidth: 1, borderColor: Colors.borderStrong, paddingHorizontal: Spacing.md, color: Colors.text, fontFamily: Fonts.sans, fontSize: 16 },
  tile: { width: 64, height: 114, borderRadius: 12, overflow: 'hidden', borderWidth: 2, borderColor: 'transparent', backgroundColor: Colors.bgCard, alignItems: 'center', justifyContent: 'center' },
  tileOn: { borderColor: Colors.accent },
  tileImage: { width: '100%', height: '100%' },
  tileText: { fontFamily: Fonts.sans, fontSize: 12, color: Colors.textMuted },
  chips: { flexDirection: 'row', gap: Spacing.sm },
  chipButton: { flex: 1, height: 40, borderRadius: Radius.chip, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.bgCard, alignItems: 'center', justifyContent: 'center' },
  chipButtonOn: { borderColor: Colors.accent },
  chipLabel: { fontFamily: Fonts.sansBold, fontSize: 13, color: Colors.textMuted },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4 },
  switchLabel: { fontFamily: Fonts.sans, fontSize: 15, color: Colors.text },
  statPreview: { alignSelf: 'center', width: 180, height: 120, borderRadius: 14, backgroundColor: Colors.bgCard, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  note: { fontFamily: Fonts.sans, fontSize: 12, color: Colors.textMuted, lineHeight: 18 },
  dot: { position: 'absolute', width: 12, height: 12, borderRadius: 6, backgroundColor: Colors.accent, borderWidth: 2, borderColor: Colors.text },
  error: { fontFamily: Fonts.sans, fontSize: 13, color: Colors.danger },
  footer: { padding: Spacing.md },
  cta: { height: 56, borderRadius: Radius.pill + 2, backgroundColor: Colors.accent, alignItems: 'center', justifyContent: 'center' },
  ctaText: { fontFamily: Fonts.sansBold, fontSize: 16, color: Colors.accentText },
});
