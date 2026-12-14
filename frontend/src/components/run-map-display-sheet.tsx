import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { RunSheet } from '@/components/run-measurement';
import { Colors, Fonts } from '@/constants/theme';
import type { RunMapDisplay } from '@/lib/run-map-display-store';

const options = [
  { mode: 'map', label: '지도' },
  { mode: 'detailed', label: '상세 지도' },
  { mode: 'route', label: '경로만' },
] as const;

type Props = {
  visible: boolean;
  selected: RunMapDisplay;
  onSelect: (mode: RunMapDisplay) => void;
  onClose: () => void;
};

export function RunMapDisplaySheet({ visible, selected, onSelect, onClose }: Props) {
  return <RunSheet visible={visible} title="지도 표시" onClose={onClose}>
    <View style={styles.options} accessibilityRole="radiogroup">
      {options.map(({ mode, label }) => {
        const checked = mode === selected;
        return <Pressable key={mode} accessibilityRole="radio" accessibilityLabel={label}
          accessibilityState={{ checked }} onPress={() => onSelect(mode)} style={styles.option}>
          <View style={[styles.preview, checked && styles.selected]}>
            <MapThumbnail mode={mode} />
            {checked ? <View style={styles.check}>
              <SymbolView name="checkmark" size={10} tintColor={Colors.bg} weight="bold" />
            </View> : null}
          </View>
          <Text style={[styles.label, checked && styles.selectedLabel]} numberOfLines={1} adjustsFontSizeToFit>{label}</Text>
        </Pressable>;
      })}
    </View>
    <Text style={styles.caption}>모든 러닝 지도에 적용돼요.</Text>
  </RunSheet>;
}

const gridDots = Array.from({ length: 7 }, (_, row) =>
  Array.from({ length: 6 }, (_, column) => `M${8 + column * 16} ${8 + row * 16}h0.01`).join('')
).join('');

function MapThumbnail({ mode }: { mode: RunMapDisplay }) {
  return <Svg width="100%" height="100%" viewBox="0 0 100 116" preserveAspectRatio="xMidYMid slice">
    {mode === 'route' ? (
      <Path d={gridDots} stroke="#2E343B" strokeWidth={2} strokeLinecap="round" />
    ) : <>
      <Rect width={100} height={116} fill="#1A1D22" />
      <Path d="M0 46L100 54M66 0L74 116" stroke="#30353C" strokeWidth={8} />
      <Path d="M28 0L24 116" stroke="#292D33" strokeWidth={4} />
      <Rect x={6} y={36} width={22} height={4} rx={2} fill="#5B636D" />
      {mode === 'detailed' ? <>
        <Circle cx={14} cy={18} r={5} fill="#E07A3A" />
        <Circle cx={48} cy={22} r={5} fill="#D4A23A" />
        <Circle cx={88} cy={96} r={5} fill="#B9578F" />
        <Circle cx={12} cy={92} r={5} fill="#3E9B5B" />
      </> : <Rect x={78} y={80} width={16} height={4} rx={2} fill="#5B636D" />}
    </>}
    <Path d="M40 100L44 76L60 64L72 30" stroke={Colors.accent} strokeWidth={3}
      strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </Svg>;
}

const styles = StyleSheet.create({
  options: { flexDirection: 'row', gap: 10 },
  option: { flex: 1, minWidth: 0, gap: 8 },
  preview: { height: 116, borderRadius: 16, borderWidth: 2, borderColor: Colors.borderStrong, backgroundColor: Colors.bg, overflow: 'hidden' },
  selected: { borderColor: Colors.accent },
  check: { position: 'absolute', top: 7, right: 7, width: 20, height: 20, borderRadius: 10, backgroundColor: Colors.accent, alignItems: 'center', justifyContent: 'center' },
  label: { color: Colors.textMuted, fontFamily: Fonts.sansBold, fontSize: 14, textAlign: 'center' },
  selectedLabel: { color: Colors.text },
  caption: { color: Colors.textMuted, fontFamily: Fonts.sans, fontSize: 13, textAlign: 'center' },
});
