import { useEffect, useRef, useSyncExternalStore } from 'react';
import { AppState, StyleSheet, View } from 'react-native';

import { BottomToast, type ToastContent } from '@/components/toast';
import {
  commitDelete, deleteState, dismissFailed, finishStoredDeletes, onDeleteState, retryDelete, undoDelete,
} from '@/lib/pending-delete';
import { deletedText } from '@/lib/runaries';
import { TAB_BAR_HEIGHT } from '@/state/home-tabs';

// FRD: group-drawing §1 삭제와 되돌리기, common-rules §9 알림 (토스트)
// 삭제와 되돌리기는 홈과 러너리즈 탭이 함께 쓴다. 탭 바깥에 하나만 두어, 다른 탭에 다녀와도 되돌릴 시간이 이어진다.

export function HomeToast({ ready, visible, notice, onHideNotice }: {
  /** 로그인을 확인한 뒤다 */
  ready: boolean;
  /** 홈과 러너리즈 탭에서만 보인다. 다른 탭에서는 시간만 이어 간다 */
  visible: boolean;
  notice: ToastContent | null;
  onHideNotice: (key: number) => void;
}) {
  const deletes = useSyncExternalStore(onDeleteState, deleteState);
  // 되돌릴 시간이 남은 채 앱을 벗어나면 그때 지운다. 꺼져서 못 지운 것은 열 때 마저 지운다
  const finished = useRef(false);
  useEffect(() => {
    if (!ready) return;
    if (!finished.current) { finished.current = true; void finishStoredDeletes(); }
    const sub = AppState.addEventListener('change', (next) => { if (next === 'background') void commitDelete(); });
    return () => sub.remove();
  }, [ready]);

  const toast: ToastContent | null = deletes.pending
    ? { key: deletes.pending.key, title: deletedText(deletes.pending.items), icon: 'none', actionLabel: '되돌리기', onAction: undoDelete }
    : deletes.failed
      ? { key: deletes.failed.key, title: `${deletes.failed.items.length}개를 삭제하지 못했어요`, icon: 'alert', actionLabel: '다시 시도', onAction: retryDelete }
      : notice;
  const hide = (key: number) => {
    void commitDelete(key);
    dismissFailed(key);
    onHideNotice(key);
  };
  return (
    <View pointerEvents={visible ? 'box-none' : 'none'} accessibilityElementsHidden={!visible}
      style={[StyleSheet.absoluteFill, !visible && styles.hidden]}>
      <BottomToast toast={toast} onHide={hide} bottomOffset={TAB_BAR_HEIGHT} />
    </View>
  );
}

const styles = StyleSheet.create({ hidden: { opacity: 0 } });
