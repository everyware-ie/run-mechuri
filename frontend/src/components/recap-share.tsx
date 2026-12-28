import { makeImageFromView } from '@shopify/react-native-skia';
import * as Clipboard from 'expo-clipboard';
import * as FileSystem from 'expo-file-system/legacy';
import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { InstagramMissingSheet } from '@/components/instagram-missing-sheet';
import { LABEL } from '@/components/recap-card-parts';
import { StoryFrame, StorySticker, type RecapScene } from '@/components/recap-story';
import { BottomToast, type ToastContent } from '@/components/toast';
import { Colors, Fonts } from '@/constants/theme';
import { loadPhotoLibrary } from '@/hooks/use-save-to-photos';
import type { CardKey } from '@/lib/recap-format';

import InstagramStoryShare from '../../modules/instagram-story-share/src/InstagramStoryShareModule';

// 시안 S1a 카드 한 장 공유 · 사진. 밖으로 나갈 이미지를 그대로 보여 주고(PRD), 본문과 링크는 따로 복사한다.
// 버튼은 사진으로 저장과 Instagram 스토리 공유 두 개다(2026-12-28 지민).
// 영상 공유(S1b)는 1차에서 뺐다(2026-12-27). 공유 창을 연 기록은 서버 단계(FRD §8)에서 붙인다.

const PREVIEW = 220;
const CAPTURE = 360; // 3배 화면에서 1080×1920

type Props = { scene: RecapScene; card: CardKey; index: number; total: number; text: string; onClose: () => void };

export function RecapShare({ scene, card, index, total, text, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const captureRef = useRef<View>(null);
  const stickerRef = useRef<View>(null);
  const files = useRef<Partial<Record<'frame' | 'sticker', Promise<string>>>>({});
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<ToastContent | null>(null);
  const [missing, setMissing] = useState(false);
  const toastKey = useRef(0);
  const show = (content: Omit<ToastContent, 'key'>) => setToast({ ...content, key: ++toastKey.current });

  // 경로가 늦게 오거나 바뀌면 미리보기와 같은 그림을 다시 찍는다
  useEffect(() => { files.current = {}; }, [scene.points, scene.showRoute, scene.chosen?.id]);

  // 화면 밖에 그려 둔 원본 크기 카드를 한 번만 그림 파일로 만든다. 실패하면 다음에 다시 만든다.
  // frame은 사진 저장용 액자 그림, sticker는 인스타 스티커용 투명 모서리 카드다
  const image = (kind: 'frame' | 'sticker' = 'frame') => {
    const made = files.current[kind] ?? (async () => {
      const shot = await makeImageFromView(kind === 'frame' ? captureRef : stickerRef);
      if (!shot) throw new Error('카드를 그림으로 만들지 못했습니다');
      const path = `${FileSystem.cacheDirectory}recap-${kind}-${card}-${Date.now()}.png`;
      await FileSystem.writeAsStringAsync(path, shot.encodeToBase64(), { encoding: FileSystem.EncodingType.Base64 });
      return path;
    })();
    files.current[kind] = made;
    made.catch(() => { if (files.current[kind] === made) delete files.current[kind]; });
    return made;
  };

  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try { await work(); } finally { setBusy(false); }
  };

  const save = () => run(async () => {
    try {
      const { requestPermissionsAsync, saveToLibraryAsync } = await loadPhotoLibrary();
      if ((await requestPermissionsAsync(true)).status !== 'granted') {
        show({ title: '사진 앱 권한이 필요해요', icon: 'alert', actionLabel: '설정 열기', onAction: () => { void Linking.openSettings(); } });
        return;
      }
      const path = await image();
      await saveToLibraryAsync(path);
      show({ title: '사진을 저장했어요', icon: 'check', thumbnail: path });
    } catch {
      show({ title: '저장하지 못했어요', icon: 'alert', actionLabel: '다시 시도', onAction: () => { void save(); } });
    }
  });

  // 경로 꾸미기 결과물 공유와 같은 길: 인스타가 없으면 사진 저장을 권한다
  const share = () => run(async () => {
    try {
      if (!(await Linking.canOpenURL('instagram-stories://share'))) { setMissing(true); return; }
      // 카드를 스티커로, 배경은 카드 바탕색으로 넘긴다. 함수가 없는 62번 빌드는 액자 그림을 배경으로 넘긴다
      if (InstagramStoryShare.shareStickerToStory) await InstagramStoryShare.shareStickerToStory(await image('sticker'), Colors.bg, Colors.bg);
      else await InstagramStoryShare.shareImageToStory(await image());
    } catch {
      show({ title: '공유하지 못했어요', icon: 'alert', actionLabel: '다시 시도', onAction: () => { void share(); } });
    }
  });

  const copy = async () => {
    const ok = await Clipboard.setStringAsync(text).catch(() => false);
    show(ok ? { title: '본문을 복사했어요', icon: 'check' } : { title: '복사하지 못했어요', icon: 'alert' });
  };

  const [body, link] = text.split('\n');

  return (
    <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      <View style={[styles.screen, { paddingTop: insets.top }]}>
        <View style={styles.nav}>
          <Pressable onPress={onClose} hitSlop={8} accessibilityRole="button" accessibilityLabel="뒤로" style={styles.iconBtn}>
            <SymbolView name="chevron.left" size={18} tintColor={Colors.text} />
          </Pressable>
          <Text style={styles.navTitle}>카드 {index + 1} 공유</Text>
          <View style={styles.iconBtn} />
        </View>

        {/* 작은 화면(iPhone SE)과 큰 글씨에서도 버튼까지 닿게 스크롤한다 */}
        <ScrollView style={{ flex: 1 }} contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 34 }]}>
          <View style={styles.preview} accessibilityRole="image" accessibilityLabel="밖으로 나갈 이미지">
            <StoryFrame scene={scene} card={card} index={index} total={total} width={PREVIEW} />
          </View>

          <View style={styles.textBox}>
            <Text style={styles.mono}>함께 올릴 본문</Text>
            <Text style={styles.text}>{body}{'\n'}<Text style={styles.link}>{link}</Text></Text>
            <Pressable onPress={() => { void copy(); }} accessibilityRole="button" style={styles.copy}>
              <SymbolView name="doc.on.doc" size={14} tintColor={Colors.text} />
              <Text style={styles.copyText}>본문 복사</Text>
            </Pressable>
          </View>

          <View style={{ flex: 1 }} />
          <View style={styles.buttons}>
            <Pressable onPress={() => { void save(); }} disabled={busy} accessibilityRole="button" style={[styles.secondary, busy && styles.off]}>
              <Text style={styles.secondaryText}>사진으로 저장</Text>
            </Pressable>
            <Pressable onPress={() => { void share(); }} disabled={busy} accessibilityRole="button" style={[styles.primary, busy && styles.off]}>
              <Text style={styles.primaryText}>Instagram 공유</Text>
            </Pressable>
          </View>
        </ScrollView>

        {/* 저장·공유할 원본 크기 카드. 화면 밖에 그려 두고 그림으로 찍는다 */}
        <View style={styles.offscreen} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <StoryFrame ref={captureRef} scene={scene} card={card} index={index} total={total} width={CAPTURE} />
          <StorySticker ref={stickerRef} scene={scene} card={card} index={index} total={total} width={CAPTURE} />
        </View>

        <InstagramMissingSheet visible={missing} description="대신 사진을 기기에 저장해서 나중에 올려주세요." primaryLabel="사진 저장"
          onPrimary={() => { setMissing(false); void save(); }} onClose={() => setMissing(false)} />

        <BottomToast toast={toast} onHide={key => setToast(now => (now?.key === key ? null : now))} bottomOffset={90} />
      </View>
    </Modal>
  );
}

// 시안 .nav, .nav-title, S1a 본문 상자, .btn-sec, .btn-primary 값
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  nav: { height: 44, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  navTitle: { flex: 1, textAlign: 'center', fontFamily: Fonts.sansBold, fontSize: 17, color: Colors.text },
  body: { flexGrow: 1, paddingHorizontal: 24, paddingTop: 4, gap: 12 },
  preview: { alignSelf: 'center', borderRadius: 10, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(237,241,245,0.1)' },
  textBox: { borderRadius: 16, backgroundColor: Colors.bgCard, paddingVertical: 12, paddingHorizontal: 16, gap: 6 },
  mono: { fontFamily: LABEL, fontSize: 11, letterSpacing: 1.3, color: Colors.textMuted },
  text: { fontFamily: Fonts.sans, fontSize: 14, lineHeight: 21, color: Colors.text },
  link: { color: '#7FB0FF' },
  copy: { alignSelf: 'flex-start', minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6 },
  copyText: { fontFamily: Fonts.sansBold, fontSize: 14, color: Colors.text },
  buttons: { flexDirection: 'row', gap: 10 },
  secondary: { flex: 1, height: 56, borderRadius: 28, borderWidth: 1, borderColor: Colors.borderStrong, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { fontFamily: Fonts.sansBold, fontSize: 16, color: Colors.text },
  primary: { flex: 1, height: 56, borderRadius: 28, backgroundColor: Colors.accent, alignItems: 'center', justifyContent: 'center' },
  primaryText: { fontFamily: Fonts.sansBold, fontSize: 17, color: Colors.accentText },
  off: { opacity: 0.4 },
  offscreen: { position: 'absolute', left: -10000, top: 0 },
});
