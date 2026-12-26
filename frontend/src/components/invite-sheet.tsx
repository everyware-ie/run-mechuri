import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Colors, Fonts } from '@/constants/theme';
import type { BoardView } from '@/lib/drawing';
import { shareInvite } from '@/lib/invite-share';
import { boardName, inviteMessage, periodText } from '@/lib/runaries';
import { BigButton, BottomSheet } from './sheet';

// FRD: docs/specs/frd/group-drawing.md §3 초대와 참여
/** 이미 시작한 것에 친구를 더 부른다. 만들기 창과 같은 모양이고 이름과 기간은 보기만 한다. */
export function InviteSheet({ board, today, visible, onClose, onCopied }: {
  board: BoardView; today: string; visible: boolean; onClose: () => void; onCopied: (ok: boolean) => void;
}) {
  const [busy, setBusy] = useState(false);
  const send = async () => {
    if (busy) return;
    setBusy(true);
    const sent = await shareInvite(board, today);
    setBusy(false);
    if (sent) onClose();
  };
  const copy = async () => {
    const ok = await Clipboard.setStringAsync(inviteMessage(board, today)).catch(() => false);
    onClose();
    onCopied(ok);
  };
  return (
    <BottomSheet visible={visible} onClose={onClose}>
      <Text style={styles.title}>친구 초대하기</Text>
      <View>
        <View style={styles.row}><Text style={styles.label}>이름</Text><Text numberOfLines={1} style={styles.value}>{boardName(board, today)}</Text></View>
        <View style={styles.row}><Text style={styles.label}>기간</Text><Text numberOfLines={1} style={styles.value}>{periodText(board)}</Text></View>
      </View>
      <BigButton title="카카오톡으로 초대" busy={busy} onPress={() => { void send(); }} />
      <BigButton title="링크 복사" tone="gray" onPress={() => { void copy(); }} />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: Fonts.sansBold, fontSize: 22, color: Colors.text, marginBottom: 2 },
  row: { height: 38, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 20 },
  label: { fontFamily: Fonts.sansBold, fontSize: 15, color: Colors.text },
  value: { flexShrink: 1, fontFamily: Fonts.sans, fontSize: 15, color: Colors.textMuted },
});
