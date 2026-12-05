import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Image, PanResponder, Pressable, StyleSheet, Text, View, type ImageSourcePropType } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Colors, Fonts } from '@/constants/theme';

export type ToastContent = {
  /** 같은 내용이 이어져도 새 알림으로 띄우려고 둔다. 새 key가 오면 앞의 알림을 바꾼다. */
  key: number;
  title: string;
  message?: string;
  /** 각 문장은 공간이 모자랄 때 다음 줄로 통째로 옮긴다. */
  messageParts?: readonly string[];
  /** 왼쪽 썸네일(9:16). 없으면 icon을 보인다. */
  thumbnail?: string;
  artwork?: ImageSourcePropType;
  icon?: 'check' | 'alert' | 'none';
  actionLabel?: string;
  onAction?: () => void;
};

const SHOW_MS = 3000;
const SHOW_WITH_ACTION_MS = 5000;
const DISMISS_DRAG = 24;

// FRD: common-rules §9 알림 (토스트)
// 방금 누른 버튼의 결과를 화면 아래, 안전 영역 위에 잠깐 띄운다. 한 번에 하나만 보이고,
// 3초(버튼이 있으면 5초) 뒤 사라지며 아래로 끌어 바로 닫을 수 있다.
// 화면의 SafeAreaView 바깥, 맨 위 View의 마지막 자식으로 둔다. 하단 탭 바나 아래에 붙은
// 주 버튼이 있는 화면은 그 높이를 bottomOffset으로 넘겨 가리지 않게 한다.
export function BottomToast({ toast, onHide, bottomOffset = 0 }: {
  toast: ToastContent | null;
  /** 닫힌 알림의 key. 그사이 새 알림이 왔으면 그것은 지우지 않도록 key로 확인한다. */
  onHide: (key: number) => void;
  bottomOffset?: number;
}) {
  if (!toast) return null;
  return <ToastCard key={toast.key} toast={toast} onHide={onHide} bottomOffset={bottomOffset} />;
}

function ToastCard({ toast, onHide, bottomOffset }: { toast: ToastContent; onHide: (key: number) => void; bottomOffset: number }) {
  const insets = useSafeAreaInsets();
  const [appear] = useState(() => new Animated.Value(0));
  const [drag] = useState(() => new Animated.Value(0));
  const [translateY] = useState(() => Animated.add(appear.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }), drag));
  const closing = useRef(false);
  const onHideRef = useRef(onHide);
  useEffect(() => { onHideRef.current = onHide; }, [onHide]);

  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    const key = toast.key;
    Animated.timing(appear, { toValue: 0, duration: 160, useNativeDriver: true }).start(({ finished }) => {
      if (finished) onHideRef.current(key);
    });
  }, [appear, toast.key]);
  const closeRef = useRef(close);
  useEffect(() => { closeRef.current = close; }, [close]);

  // 부모가 다시 그려질 때마다 toast 객체가 새로 오므로, 뜰 때의 내용으로 한 번만 띄운다.
  // 내용이 바뀌는 새 알림은 key가 달라 이 카드가 통째로 바뀐다.
  const [shown] = useState(toast);
  // 화면을 떠나거나 새 알림으로 바뀌면 남은 애니메이션을 멈춘다.
  useEffect(() => () => appear.stopAnimation(), [appear]);
  useEffect(() => {
    Animated.spring(appear, { toValue: 1, speed: 18, bounciness: 4, useNativeDriver: true }).start();
    AccessibilityInfo.announceForAccessibility([shown.title, shown.messageParts?.join(' ') ?? shown.message].filter(Boolean).join(', '));
    const timer = setTimeout(close, shown.actionLabel ? SHOW_WITH_ACTION_MS : SHOW_MS);
    return () => clearTimeout(timer);
  }, [appear, close, shown]);

  const [pan] = useState(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dy) > 4,
    onPanResponderMove: (_, gesture) => drag.setValue(Math.max(0, gesture.dy)),
    onPanResponderRelease: (_, gesture) => {
      if (gesture.dy > DISMISS_DRAG) closeRef.current();
      else Animated.spring(drag, { toValue: 0, useNativeDriver: true }).start();
    },
  }));

  return (
    <Animated.View
      {...pan.panHandlers}
      accessibilityLiveRegion="polite"
      style={[styles.wrap, { bottom: insets.bottom + 12 + bottomOffset, opacity: appear, transform: [{ translateY }] }]}>
      <View style={styles.card}>
        {toast.thumbnail ? (
          <View style={styles.thumbWrap}>
            <Image source={{ uri: toast.thumbnail }} style={styles.thumb} />
            <View style={styles.thumbBadge}>
              <SymbolView name="checkmark" size={9} weight="bold" tintColor={Colors.bg} />
            </View>
          </View>
        ) : toast.artwork ? (
          <Image source={toast.artwork} style={styles.artwork} accessible={false} />
        ) : toast.icon !== 'none' ? (
          <View style={styles.iconCircle}>
            <SymbolView name={toast.icon === 'alert' ? 'exclamationmark' : 'checkmark'} size={13} weight="bold" tintColor={Colors.text} />
          </View>
        ) : null}
        <View style={styles.texts}>
          <Text style={styles.title}>{toast.title}</Text>
          {toast.messageParts ? (
            <View style={styles.messageParts}>
              {toast.messageParts.map(part => <Text key={part} style={styles.message}>{part}</Text>)}
            </View>
          ) : toast.message ? <Text style={styles.message}>{toast.message}</Text> : null}
        </View>
        {toast.actionLabel && toast.onAction ? (
          <Pressable
            accessibilityRole="button"
            hitSlop={10}
            onPress={() => { toast.onAction?.(); close(); }}
            style={styles.action}>
            <Text style={styles.actionText}>{toast.actionLabel}</Text>
          </Pressable>
        ) : null}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 16, right: 16 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 56,
    paddingVertical: 10,
    paddingLeft: 10,
    paddingRight: 14,
    borderRadius: 18,
    backgroundColor: Colors.bgToast,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    shadowColor: '#000',
    shadowOpacity: 0.45,
    shadowRadius: 15,
    shadowOffset: { width: 0, height: 10 },
  },
  thumbWrap: { width: 32, height: 56 },
  thumb: { width: 32, height: 56, borderRadius: 6 },
  thumbBadge: {
    position: 'absolute',
    right: -6,
    bottom: -4,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: Colors.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  artwork: { width: 36, height: 40, resizeMode: 'contain' },
  iconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(237,241,245,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  texts: { flex: 1, gap: 3 },
  title: { fontFamily: Fonts.sansBold, fontSize: 14, color: Colors.text },
  messageParts: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 3 },
  message: { flexShrink: 1, fontFamily: Fonts.sans, fontSize: 12, color: Colors.textMuted },
  action: { paddingVertical: 6, paddingHorizontal: 4 },
  actionText: { fontFamily: Fonts.sansBold, fontSize: 13, color: Colors.text },
});
