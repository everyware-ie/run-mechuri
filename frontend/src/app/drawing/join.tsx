import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenHeader } from '@/components/screen-header';
import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import { inviteIdFromText } from '@/lib/drawing';

// FRD: docs/specs/frd/group-drawing.md §3 초대와 참여 (링크 붙여 넣기)
// 메신저가 앱 전용 주소를 눌러지는 링크로 만들어 주지 않아도, 받은 글을 복사해 붙여 넣으면 참여할 수 있다.

export default function JoinDrawingScreen() {
  const [text, setText] = useState('');
  const id = inviteIdFromText(text);
  const notFound = text.trim().length > 0 && !id;

  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader title="초대 링크로 참여" />
      <View style={styles.body}>
        <Text style={styles.title}>받은 초대를 붙여 넣어 주세요</Text>
        <Text style={styles.sub}>친구가 보낸 글이나 링크를 복사해서 아래 칸에 붙여 넣으면 함께 그리기를 찾아요.</Text>
        <TextInput
          value={text} onChangeText={setText} multiline autoFocus autoCapitalize="none" autoCorrect={false}
          placeholder={'Runary 함께 그리기에 참여해 주세요\nfrontend://drawing/invite/...'} placeholderTextColor={Colors.textMuted}
          accessibilityLabel="받은 초대 글이나 링크"
          style={[styles.input, id && styles.inputOk, notFound && styles.inputBad]} />
        {id && <Text style={styles.ok}>초대 링크를 확인했어요</Text>}
        {notFound && <Text style={styles.bad}>초대 링크를 찾지 못했어요. 받은 글을 통째로 붙여 넣어 보세요</Text>}
      </View>
      <View style={styles.footer}>
        <Pressable disabled={!id} onPress={() => id && router.replace(`/drawing/invite/${id}`)} accessibilityRole="button"
          style={[styles.cta, !id && { opacity: 0.4 }]}>
          <Text style={styles.ctaText}>참여하러 가기</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.bg },
  body: { flex: 1, paddingHorizontal: Spacing.md, paddingTop: Spacing.md, gap: Spacing.sm },
  title: { fontFamily: Fonts.sansBold, fontSize: 22, color: Colors.text },
  sub: { fontFamily: Fonts.sans, fontSize: 13, lineHeight: 19, color: Colors.textMuted },
  input: {
    minHeight: 130, marginTop: Spacing.sm, padding: Spacing.md, borderRadius: Radius.card, borderWidth: 1.5, borderColor: Colors.border,
    backgroundColor: Colors.bgCard, fontFamily: Fonts.sans, fontSize: 14, lineHeight: 20, color: Colors.text, textAlignVertical: 'top',
  },
  inputOk: { borderColor: '#7DDBA0' },
  inputBad: { borderColor: Colors.danger },
  ok: { fontFamily: Fonts.sansBold, fontSize: 13, color: '#7DDBA0' },
  bad: { fontFamily: Fonts.sans, fontSize: 13, color: Colors.danger },
  footer: { padding: Spacing.md },
  cta: { height: 56, borderRadius: Radius.pill + 2, backgroundColor: Colors.accent, alignItems: 'center', justifyContent: 'center' },
  ctaText: { fontFamily: Fonts.sansBold, fontSize: 16, color: Colors.accentText },
});
