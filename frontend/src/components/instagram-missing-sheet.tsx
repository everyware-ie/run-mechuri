import { useIsFocused } from 'expo-router';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors, FontSize, Fonts, Radius, Spacing } from '@/constants/theme';

import { ThemedButton } from './ui';

// "3a" 시안(메추리 앱 시안 (오프라인)) S8b-상세: 인스타그램 미설치 안내는 OS 기본
// Alert가 아니라 앱 디자인("1a 야간 네온")에 맞춘 카드로 보여준다(2026-09-08,
// 이미지 UI 반영 — docs/product/features/export-and-share.md 참고). §3-2: 배경을
// 살짝 남기고 어둡게 스크림을 깔아 "화면 안에서" 안내가 뜨는 느낌을 낸다.
//
// 두 결과물 화면 모두 기기 저장 버튼으로 이어질 수 있다.
// 홈에 남긴 영상과 사진 앱에 저장한 영상은 별개다.
type Props = {
  visible: boolean;
  description: string;
  primaryLabel?: string;
  onPrimary?: () => void;
  onClose: () => void;
};

export function InstagramMissingSheet({ visible, description, primaryLabel, onPrimary, onClose }: Props) {
  const focused = useIsFocused(); // 초대 링크로 열린 화면을 가리지 않게 감춘다
  return (
    <Modal visible={visible && focused} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.scrim}>
        <View style={styles.card}>
          <Text style={styles.title}>인스타그램이 없습니다</Text>
          <Text style={styles.desc}>{description}</Text>
          {onPrimary && primaryLabel && (
            <ThemedButton title={primaryLabel} onPress={onPrimary} style={styles.primaryButton} />
          )}
          <Pressable onPress={onClose} style={styles.closeButton}>
            <Text style={styles.closeText}>닫기</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: {
    flex: 1,
    backgroundColor: 'rgba(11,13,16,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.lg,
  },
  card: {
    alignSelf: 'stretch',
    backgroundColor: Colors.bgCard,
    borderRadius: Radius.card,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.lg,
    gap: Spacing.sm,
  },
  title: { fontFamily: Fonts.sansBold, fontSize: 18, color: Colors.text },
  desc: {
    fontFamily: Fonts.sans,
    fontSize: FontSize.note,
    color: Colors.textMuted,
    lineHeight: 18,
    marginBottom: Spacing.sm,
  },
  primaryButton: { marginTop: Spacing.xs },
  closeButton: { alignItems: 'center', paddingVertical: Spacing.sm },
  closeText: { fontFamily: Fonts.sansBold, fontSize: FontSize.body, color: Colors.textMuted },
});
