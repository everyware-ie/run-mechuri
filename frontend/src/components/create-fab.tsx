import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState, type ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CreateSheet } from '@/components/create-sheet';
import { RunariesIcon } from '@/components/runaries-icon';
import { Colors, FontSize, Fonts } from '@/constants/theme';
import { accountEnabled } from '@/lib/account';
import { openCreated, withLogin } from '@/lib/runaries-navigation';
import { TAB_BAR_HEIGHT } from '@/state/home-tabs';

// FRD: home-running-tabs §2 `+` 버튼

const SIZE = 60;
const EDGE = 18;
const ABOVE_TAB = 14;
/** 목록의 마지막 줄이 `+`에 가리지 않게 두는 아래 여백 */
export const FAB_SPACE = SIZE + ABOVE_TAB + 16;

/** 홈과 러너리즈의 오른쪽 아래. 누르면 뒤가 어두워지고 만들 수 있는 것 둘이 펼쳐진다. */
export function CreateFab() {
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const makeVideo = () => { setOpen(false); router.push('/record-selection'); };
  const startRunaries = () => { setOpen(false); withLogin(() => setCreating(true)); };
  return (
    <>
      {/* 서버가 없는 빌드에서는 만들 것이 영상뿐이라 바로 간다 */}
      <Pressable onPress={accountEnabled ? () => setOpen(true) : makeVideo} accessibilityRole="button"
        accessibilityLabel={accountEnabled ? '만들기' : '영상 만들기'} accessibilityState={accountEnabled ? { expanded: open } : undefined}
        style={({ pressed }) => [styles.round, styles.fab, pressed && { opacity: 0.85 }]}>
        <SymbolView name="plus" size={26} weight="semibold" tintColor={Colors.accentText} />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.scrim} onPress={() => setOpen(false)} accessible={false} />
        <View style={[styles.menu, { bottom: insets.bottom + TAB_BAR_HEIGHT + ABOVE_TAB }]} pointerEvents="box-none">
          <Item title="러너리즈 시작" onPress={startRunaries} icon={<RunariesIcon size={24} color={Colors.text} />} />
          <Item title="영상 만들기" primary onPress={makeVideo} icon={<SymbolView name="play.rectangle" size={24} tintColor={Colors.accentText} />} />
          <Pressable onPress={() => setOpen(false)} accessibilityRole="button" accessibilityLabel="닫기" style={[styles.round, styles.close]}>
            <SymbolView name="xmark" size={22} weight="semibold" tintColor={Colors.text} />
          </Pressable>
        </View>
      </Modal>
      <CreateSheet visible={creating} onClose={() => setCreating(false)}
        onCreated={(board, next) => { setCreating(false); openCreated(board, next); }} />
    </>
  );
}

function Item({ title, icon, primary, onPress }: { title: string; icon: ReactNode; primary?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={title}
      style={({ pressed }) => [styles.item, primary && { backgroundColor: Colors.accent }, pressed && { opacity: 0.8 }]}>
      {icon}
      <Text style={[styles.itemText, primary && { color: Colors.accentText }]}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  round: { width: SIZE, height: SIZE, borderRadius: SIZE / 2, alignItems: 'center', justifyContent: 'center' },
  fab: {
    position: 'absolute', right: EDGE, bottom: ABOVE_TAB, backgroundColor: Colors.accent,
    shadowColor: '#000', shadowOpacity: 0.45, shadowRadius: 12, shadowOffset: { width: 0, height: 6 },
  },
  close: { backgroundColor: Colors.bgRaised, marginTop: 4 },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(6,8,10,0.74)' },
  menu: { position: 'absolute', right: EDGE, alignItems: 'flex-end', gap: 12 },
  item: { height: 56, borderRadius: 28, paddingLeft: 18, paddingRight: 22, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: Colors.bgRaised },
  itemText: { fontFamily: Fonts.sansBold, fontSize: FontSize.name, color: Colors.text },
});
