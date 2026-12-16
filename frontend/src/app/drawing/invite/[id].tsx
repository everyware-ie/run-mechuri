import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenHeader } from '@/components/screen-header';
import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import { MAX_CELLS, errorText, getPreview, joinBoard, type Preview } from '@/lib/drawing';

// FRD: docs/specs/frd/group-drawing.md §3 초대와 참여

export default function InviteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getPreview(id).then(setPreview, (e) => setError(errorText(e)));
  }, [id]);

  const join = async () => {
    setBusy(true);
    try {
      await joinBoard(id);
      router.replace(`/drawing/${id}`);
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };

  const full = preview?.full && !preview.member;
  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader title="함께 그리기" />
      <View style={styles.body}>
        {!preview ? (error ? <Text style={styles.sub}>{error}</Text> : <ActivityIndicator color={Colors.text} />) : (
          <>
            <Text style={styles.title}>
              {full ? `이미 ${MAX_CELLS}명이 다 찼어요` : `${preview.inviter || '친구'}님이 함께 그리자고 해요`}
            </Text>
            <Text style={styles.sub}>{preview.members}명 참여 · {preview.filled}칸 채움{preview.closed ? ' · 마감' : ''}</Text>
            {!!error && <Text style={styles.error}>{error}</Text>}
          </>
        )}
      </View>
      {preview && (
        <View style={styles.footer}>
          {full || preview.closed ? (
            <>
              <Pressable style={styles.cta} onPress={() => router.replace('/drawing/new')}>
                <Text style={styles.ctaText}>새로 만들기</Text>
              </Pressable>
              <Pressable style={styles.secondary} onPress={() => router.back()}><Text style={styles.secondaryText}>닫기</Text></Pressable>
            </>
          ) : (
            <>
              <Pressable style={styles.cta} onPress={preview.member ? () => router.replace(`/drawing/${id}`) : join} disabled={busy}>
                {busy ? <ActivityIndicator color={Colors.accentText} /> : <Text style={styles.ctaText}>{preview.member ? '함께 그리기 열기' : '참여하기'}</Text>}
              </Pressable>
              <Pressable style={styles.secondary} onPress={() => router.back()}><Text style={styles.secondaryText}>나중에</Text></Pressable>
            </>
          )}
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.bg },
  body: { flex: 1, paddingHorizontal: Spacing.md, paddingTop: Spacing.xl, gap: Spacing.sm },
  title: { fontFamily: Fonts.sansBold, fontSize: 24, color: Colors.text, lineHeight: 32 },
  sub: { fontFamily: Fonts.sans, fontSize: 14, color: Colors.textMuted },
  error: { fontFamily: Fonts.sans, fontSize: 13, color: Colors.danger },
  footer: { padding: Spacing.md, gap: Spacing.sm },
  cta: { height: 56, borderRadius: Radius.pill + 2, backgroundColor: Colors.accent, alignItems: 'center', justifyContent: 'center' },
  ctaText: { fontFamily: Fonts.sansBold, fontSize: 16, color: Colors.accentText },
  secondary: { height: 44, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { fontFamily: Fonts.sans, fontSize: 14, color: Colors.textMuted },
});
