import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { StyleSheet, Text, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CreateSheet, type CreatedNext } from '@/components/create-sheet';
import { Loading } from '@/components/loading';
import { INVITE_SAMPLE, RUN_SAMPLE, SampleArt } from '@/components/runaries-art';
import { ScreenHeader } from '@/components/screen-header';
import { BigButton } from '@/components/sheet';
import { Colors, Fonts, Spacing } from '@/constants/theme';
import { useToday } from '@/hooks/use-on-show';
import { useRunariesBelow } from '@/hooks/use-runaries-below';
import { forgetSession, getSavedToken } from '@/lib/account';
import { markConnectedOnce } from '@/lib/connection-store';
import { DrawingError, MAX_CELLS, errorText, getPreview, joinBoard, type BoardView, type Preview } from '@/lib/drawing';
import { goBackOrRunaries } from '@/lib/navigation';
import { keepBoard } from '@/lib/pending-delete';
import { clearPendingInvite, getPendingInvite, savePendingInvite } from '@/lib/pending-invite';
import { boardName, inviteStatus, notStarted, periodBeside } from '@/lib/runaries';

// FRD: docs/specs/frd/group-drawing.md §3 초대받은 화면
// 로그인하지 않아도 보인다. `함께할게요`를 누른 뒤 로그인하면 다시 누르지 않아도 이어서 함께한다.

export default function InviteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  useRunariesBelow();
  const { width } = useWindowDimensions();
  const today = useToday();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState('');
  /** 지워졌거나 잘못된 링크다. 다시 불러와도 같다 */
  const [gone, setGone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const [artHeight, setArtHeight] = useState(0);
  const working = useRef(false);
  /** 로그인하고 돌아왔다. 다시 누르지 않아도 이어서 함께한다 */
  const resume = useRef(false);

  const enter = useCallback(async (p: Preview) => {
    if (working.current) return;
    working.current = true; setBusy(true); setError('');
    try {
      if (!(await getSavedToken())) throw new DrawingError('NO_LOGIN', 401);
      // 이미 함께하고 있어도 부른다. 내 목록에서 지웠던 것이면 목록에 돌아온다
      await joinBoard(id);
      keepBoard(id);
      await Promise.all([clearPendingInvite(), markConnectedOnce()]);
      router.replace(`/drawing/${id}`);
      // 모인 화면을 거치지 않고 바로 올리기로 간다. 뒤로 가면 모인 화면이다
      if (!p.member && !p.closed && !notStarted(p, today)) {
        router.push({ pathname: '/drawing/pick', params: { id } });
      }
    } catch (e) {
      working.current = false; setBusy(false);
      if (e instanceof DrawingError && e.status === 401) {
        // 저장된 로그인이 만료된 것도 로그인하지 않은 것과 같다. 초대로 들어온 사람에게는 첫 실행 안내를 보이지 않는다
        await Promise.all([forgetSession(), savePendingInvite({ id, title: boardName(p, today) }), markConnectedOnce()]);
        router.push('/account/login');
      } else if (e instanceof DrawingError && (e.code === 'CLOSED' || e.code === 'FULL')) {
        // 그사이 끝났거나 자리가 찼다
        setPreview({ ...p, closed: p.closed || e.code === 'CLOSED', full: p.full || e.code === 'FULL' });
      } else setError(errorText(e));
    }
  }, [id, today]);

  const load = useCallback(() => {
    let alive = true;
    setError('');
    (async () => {
      const [pending, token] = await Promise.all([getPendingInvite(), getSavedToken()]);
      if (pending?.id === id) {
        // 이 화면이 이어받았으니 바로 잊는다. 불러오지 못한 채 밀어서 나가도 홈이 다시 열지 않는다.
        // 로그인하지 않고 돌아왔을 때도, 다음에 다른 일로 로그인하면 저절로 함께하게 되지 않도록 잊는다
        await clearPendingInvite();
        resume.current = !!token;
      }
      const go = resume.current && !!token;
      if (alive && go) setBusy(true);
      const p = await getPreview(id);
      if (!alive) return;
      setPreview(p);
      if (!go) return;
      resume.current = false;
      setBusy(false);
      if (p.member || (!p.closed && !p.full)) await enter(p);
    })().catch((e) => { if (alive) { setBusy(false); setError(errorText(e)); setGone(e instanceof DrawingError && e.code === 'NO_BOARD'); } });
    return () => { alive = false; };
  }, [id, enter]);
  useFocusEffect(load);

  const later = () => { void clearPendingInvite(); goBackOrRunaries(); };
  const startNew = async () => {
    if (await getSavedToken()) setCreating(true);
    else router.push('/account/login');
  };
  const created = (board: BoardView, next: CreatedNext) => {
    setCreating(false);
    router.replace({ pathname: '/drawing/[id]', params: { id: board.id, ...(next === 'copied' ? { copied: '1' } : {}) } });
    if (next === 'pick') router.push({ pathname: '/drawing/pick', params: { id: board.id } });
  };

  const artWidth = width - Spacing.md * 2;
  const shut = !!preview && !preview.member && (preview.closed || preview.full);
  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader onBack={later} />
      {!preview ? (
        <View style={styles.center}>
          {error ? (
            <>
              <Text style={styles.sub}>{error}</Text>
              <View style={styles.wide}><BigButton title={gone ? '닫기' : '다시 시도'} tone="gray" onPress={() => { if (gone) later(); else load(); }} /></View>
            </>
          ) : <Loading label="초대 불러오는 중" />}
        </View>
      ) : shut ? (
        <View style={styles.center}>
          <SampleArt rows={RUN_SAMPLE} width={150} height={206} dimmed />
          <Text style={[styles.title, styles.centerText]}>{preview.closed ? '끝난 초대예요' : '자리가 모두 찼어요'}</Text>
          <Text style={[styles.sub, styles.centerText]}>
            {boardName(preview, today)}{preview.closed ? periodBeside(preview, today) : ` · 최대 ${MAX_CELLS}명까지예요`}
          </Text>
        </View>
      ) : (
        <View style={styles.body}>
          <Text lineBreakStrategyIOS="hangul-word" style={styles.title}>{preview.inviter ? `${preview.inviter}님이 러너리즈에\n초대했어요` : '러너리즈 초대가 왔어요'}</Text>
          <Text style={styles.sub}>
            <Text style={styles.name}>{boardName(preview, today)}</Text>{periodBeside(preview, today)}
            {'\n'}{inviteStatus(preview, today)}
          </Text>
          <View style={styles.art} onLayout={(e: LayoutChangeEvent) => setArtHeight(e.nativeEvent.layout.height)}>
            {artHeight > 0 && <SampleArt rows={INVITE_SAMPLE} width={artWidth} height={Math.min(artHeight, artWidth * 1.3)} gap={8} radius={16} />}
          </View>
        </View>
      )}
      {preview && (
        <View style={styles.footer}>
          {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          {shut ? (
            <>
              <BigButton title="새로 시작" onPress={() => { void startNew(); }} />
              <BigButton title="닫기" tone="text" onPress={later} />
            </>
          ) : (
            <>
              <BigButton title={preview.member ? '열기' : '함께할게요'} busy={busy} onPress={() => { void enter(preview); }} />
              <BigButton title="다음에 할게요" tone="text" onPress={later} />
            </>
          )}
        </View>
      )}
      <CreateSheet visible={creating} onClose={() => setCreating(false)} onCreated={created} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: Spacing.lg },
  centerText: { textAlign: 'center' },
  wide: { alignSelf: 'stretch' },
  body: { flex: 1, paddingHorizontal: Spacing.md, gap: 12 },
  title: { fontFamily: Fonts.sansBold, fontSize: 26, lineHeight: 34, color: Colors.text },
  sub: { fontFamily: Fonts.sans, fontSize: 15, lineHeight: 23, color: Colors.textMuted },
  name: { fontFamily: Fonts.sansBold, color: Colors.text },
  art: { flex: 1, marginTop: 6 },
  error: { fontFamily: Fonts.sans, fontSize: 13, color: Colors.danger, textAlign: 'center' },
  footer: { paddingHorizontal: Spacing.md, paddingTop: Spacing.sm, paddingBottom: Spacing.xs, gap: 6 },
});
