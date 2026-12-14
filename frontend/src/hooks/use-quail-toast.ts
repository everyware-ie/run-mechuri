import { useCallback, useEffect, useRef, useState } from 'react';

import type { ToastContent } from '@/components/toast';
import { discoverQuail, type QuailSource } from '@/lib/quail-discovery';

const DISCOVERY_TOASTS = {
  first: {
    title: '어, 메추리다!',
    messageParts: ['한 마리 더 숨어 있어요.', '모두 찾으면 무슨 일이..?'],
    icon: 'none',
  },
  repeat: {
    title: '다른 곳을 찾아볼까요?',
    message: '아직 한 마리가 더 숨어 있어요.',
    icon: 'none',
  },
  unlocked: {
    title: '메추리를 모두 찾았어요!',
    message: '경로 프리셋에 메추리가 찾아왔어요!',
    artwork: require('../../assets/presets/quail-discovery.png'),
  },
} satisfies Record<string, Omit<ToastContent, 'key'>>;

export function useQuailToast() {
  const [toast, setToast] = useState<ToastContent | null>(null);
  const key = useRef(0);
  const generation = useRef(0);
  const saving = useRef(false);

  const show = (content: Omit<ToastContent, 'key'>) => setToast({ ...content, key: ++key.current });
  const hide = (current: number) => setToast(shown => shown?.key === current ? null : shown);
  const clear = useCallback(() => { generation.current++; setToast(null); }, []);
  useEffect(() => () => { generation.current++; }, []);

  const find = async (source: QuailSource) => {
    if (saving.current) return;
    saving.current = true;
    const current = generation.current;
    try {
      const result = await discoverQuail(source);
      if (generation.current === current && result !== 'complete') show(DISCOVERY_TOASTS[result]);
    } catch {
      if (generation.current === current) show({
        title: '발견을 저장하지 못했어요',
        message: '한 번 더 눌러 주세요.',
        icon: 'alert',
      });
    } finally {
      saving.current = false;
    }
  };

  const showHint = () => show({
    title: '숨은 효과예요',
    message: '어딘가에 숨어 있는 친구들을 찾아 열어 보세요.',
    icon: 'none',
  });

  return { toast, hide, clear, find, showHint };
}
