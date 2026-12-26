import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors, Fonts } from '@/constants/theme';
import { goBackOrHome } from '@/lib/navigation';

// "3안" 시안의 화면 상단 행 — 네이티브 내비 바 대신 쓴다(_layout.tsx headerShown: false).
// 왼쪽 뒤로가기(←)·가운데 제목·오른쪽 슬롯. 시안 기준: ← 는 #7C8894 17px,
// 제목은 Space Grotesk 500 13px.

type Props = {
  title?: string;
  /** 제목 자리에 놓는 것(영상과 사진 전환). 줄이 그만큼 높아진다 */
  center?: ReactNode;
  /** null이면 화살표를 숨긴다. 생략하면 기본 뒤로가기를 사용한다. */
  onBack?: (() => void) | null;
  /** 오른쪽 끝 요소(예: "다음", 메뉴). 없으면 좌우 균형용 빈 자리. */
  right?: ReactNode;
};

export function ScreenHeader({ title, center, onBack, right }: Props) {
  const showBack = onBack !== null;
  return (
    <View style={styles.row}>
      <View style={styles.side}>
        {showBack && (
          <Pressable
            onPress={onBack ?? goBackOrHome}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel="뒤로">
            <Text style={styles.back}>←</Text>
          </Pressable>
        )}
      </View>
      {center ?? (title ? <Text style={styles.title}>{title}</Text> : <View />)}
      <View style={[styles.side, styles.sideRight]}>{right}</View>
    </View>
  );
}

/** 오른쪽 끝의 `⋯`. 누르는 자리만 넓히고 줄의 높이는 그대로 둔다. */
export function HeaderMore({ onPress }: { onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={12} accessibilityRole="button" accessibilityLabel="더 보기">
      <Text style={styles.more}>⋯</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingTop: 6,
    paddingBottom: 12,
  },
  // 화살표를 숨겨도 높이가 같다. 아래 화면이 올라가지 않는다
  side: { minWidth: 40, minHeight: 22, justifyContent: 'center' },
  sideRight: { alignItems: 'flex-end' },
  back: { fontSize: 20, color: Colors.textMuted, lineHeight: 22 },
  more: { fontSize: 22, color: Colors.text, lineHeight: 22 },
  title: { fontFamily: Fonts.sans, fontSize: 13, color: Colors.text },
});
