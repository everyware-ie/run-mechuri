import { useState } from 'react';
import { StyleSheet, Text, TextInput } from 'react-native';

import { Colors, Fonts } from '@/constants/theme';
import { errorText } from '@/lib/drawing';
import { MAX_BOARD_NAME } from '@/lib/runaries';
import { BigButton, CenterDialog } from './sheet';

// FRD: docs/specs/frd/group-drawing.md §2 이름, §7 이름 바꾸기와 나가기
/** 이 이름은 나에게만 보인다. 비우고 저장하면 처음 이름으로 돌아간다. */
export function RenameDialog({ initial, onClose, onSave }: { initial: string; onClose: () => void; onSave: (name: string) => Promise<void> }) {
  const [name, setName] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async () => {
    if (busy) return;
    if (name.trim() === initial) { onClose(); return; }
    setBusy(true); setError('');
    try { await onSave(name.trim()); } catch (e) { setError(errorText(e)); setBusy(false); }
  };
  return (
    <CenterDialog visible onClose={onClose} title="이름 바꾸기">
      <TextInput value={name} onChangeText={setName} maxLength={MAX_BOARD_NAME} autoFocus returnKeyType="done" selectTextOnFocus
        onSubmitEditing={() => { void save(); }} accessibilityLabel="이름" style={styles.input} />
      <Text style={[styles.note, !!error && { color: Colors.danger }]} accessibilityRole={error ? 'alert' : undefined}>
        {error || '이 이름은 나에게만 보여요'}
      </Text>
      <BigButton title="저장" busy={busy} onPress={() => { void save(); }} />
      <BigButton title="취소" tone="text" onPress={onClose} />
    </CenterDialog>
  );
}

const styles = StyleSheet.create({
  input: {
    height: 48, borderRadius: 14, borderWidth: 1.5, borderColor: Colors.borderStrong, paddingHorizontal: 14,
    fontFamily: Fonts.sans, fontSize: 16, color: Colors.text, backgroundColor: Colors.bgCard,
  },
  note: { fontFamily: Fonts.sans, fontSize: 13, color: Colors.textMuted, textAlign: 'center' },
});
