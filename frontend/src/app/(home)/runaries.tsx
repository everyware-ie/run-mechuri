import * as Clipboard from 'expo-clipboard';
import { Redirect, router, useFocusEffect } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ArchiveTile } from '@/components/archive-tile';
import { CreateFab, FAB_SPACE } from '@/components/create-fab';
import { CreateSheet } from '@/components/create-sheet';
import { RenameDialog } from '@/components/rename-dialog';
import { RUN_SAMPLE, SampleArt, ThumbStack } from '@/components/runaries-art';
import { SelectBar } from '@/components/select-bar';
import { BigButton, BottomSheet, MenuRow } from '@/components/sheet';
import { SoftButton } from '@/components/soft-button';
import { TabTitle } from '@/components/tab-title';
import { Colors, FontSize, Fonts, Radius } from '@/constants/theme';
import { accountEnabled } from '@/lib/account';
import { tellBoardChange } from '@/lib/board-changes';
import { inviteIdFromText, renameBoard } from '@/lib/drawing';
import { requestDelete } from '@/lib/pending-delete';
import {
  INTRO, boardItems, boardName, cardText, isMyTurn, keyOf, pairRows, type ArchiveItem, type BoardSummary, type PairRow,
} from '@/lib/runaries';
import { goUpload, openCreated, withLogin } from '@/lib/runaries-navigation';
import { isFresh, seenBoards } from '@/lib/seen-boards';
import { useHomeTabs } from '@/state/home-tabs';
import { useBoards } from '@/state/my-boards';

// FRD: group-drawing §1 진입
// 위에서부터 제목, 진행 중, 지난 러너리즈다. 하나도 없거나 로그인하지 않았으면 소개를 가운데에 둔다.

const PAD = 16;
const GAP = 12;
const NONE: ReadonlySet<string> = new Set();
type BoardItem = Extract<ArchiveItem, { kind: 'board' }>;
type Row = { type: 'past' } | PairRow | { type: 'failed' } | { type: 'end' };

export default function RunariesScreen() {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const tileWidth = Math.max(1, Math.floor((width - PAD * 2 - GAP) / 2));
  const { setSelecting, notify } = useHomeTabs();
  const { known, more, ongoing, ended, token, today, slow, error, moreFailed, reload, loadMore } = useBoards();
  const [seen, setSeen] = useState<ReadonlySet<string>>(NONE);
  const [selected, setSelected] = useState<ReadonlySet<string> | null>(null);
  const [creating, setCreating] = useState(false);
  const [menu, setMenu] = useState<BoardItem | null>(null);
  const [renaming, setRenaming] = useState<BoardItem | null>(null);

  useFocusEffect(useCallback(() => {
    let alive = true;
    seenBoards().then(value => { if (alive) setSeen(value); });
    // 고르다가 다른 화면으로 가면 고르기를 끝낸다. 숨긴 하단 탭도 돌아온다
    return () => { alive = false; setSelected(null); };
  }, []));
  const selecting = selected !== null;
  useEffect(() => { setSelecting(selecting); }, [selecting, setSelecting]);

  if (!accountEnabled) return <Redirect href="/" />;

  const loggedOut = token === null;
  const items = boardItems(ended);
  const none = ongoing.length === 0 && items.length === 0 && !more;
  /** 소개를 보일 때. 받기 전에는 하나도 없다고 하지 않는다 */
  const intro = loggedOut || (known && none);
  const rows: Row[] = intro || (items.length === 0 && !more) ? [] : [
    { type: 'past' }, ...pairRows(items),
    // 처음부터 받지 못한 것은 제목 아래에서 이미 알리고 있다
    ...(moreFailed && !error ? [{ type: 'failed' } as const] : []),
    ...(moreFailed || error ? [] : [{ type: 'end' } as const]),
  ];

  const paste = async () => {
    const id = inviteIdFromText(await Clipboard.getStringAsync().catch(() => ''));
    if (id) router.push(`/drawing/invite/${id}`);
    else notify({ title: '복사한 초대가 없어요', icon: 'none' });
  };
  const openItem = (item: ArchiveItem) => {
    if (selected) {
      const next = new Set(selected);
      if (!next.delete(keyOf(item))) next.add(keyOf(item));
      setSelected(next);
    } else router.push(`/drawing/${item.id}`);
  };
  const remove = (targets: ArchiveItem[]) => {
    setSelected(null);
    requestDelete(targets.map(({ kind, id }) => ({ kind, id })));
  };

  const title = (
    <TabTitle title="러너리즈" right={
      <Pressable onPress={() => { void paste(); }} accessibilityRole="button" accessibilityLabel="초대 붙여 넣기"
        style={({ pressed }) => [styles.paste, pressed && styles.pressed]}>
        <SymbolView name="link" size={18} tintColor={Colors.textMuted} />
        <Text style={styles.pasteText}>초대 붙여 넣기</Text>
      </Pressable>
    } />
  );
  const notice = !!error && !loggedOut && (
    <View style={styles.notice} accessibilityRole="alert">
      <Text lineBreakStrategyIOS="hangul-word" style={[styles.note, { flex: 1 }]}>{known ? '최신 내용을 불러오지 못했어요' : error}</Text>
      <Pressable onPress={reload} accessibilityRole="button" style={styles.retry}><Text style={styles.retryText}>다시 시도</Text></Pressable>
    </View>
  );

  const renderRow = ({ item: row }: { item: Row }) => {
    switch (row.type) {
      case 'past':
        return (
          <View style={styles.pastHead}>
            {/* 뒤에 더 있으면 몇 개인지 아직 모른다 */}
            <Head title="지난 러너리즈" count={more ? null : items.length} />
            {items.length > 0 && (
              <Pressable onPress={() => setSelected(selecting ? null : NONE)} accessibilityRole="button" style={styles.select}>
                <Text style={styles.selectText}>{selecting ? '취소' : '선택'}</Text>
              </Pressable>
            )}
          </View>
        );
      case 'pair':
        return (
          <View style={styles.pair}>
            {row.items.map((item) => (
              <ArchiveTile key={keyOf(item)} item={item} width={tileWidth} token={token ?? null} today={today}
                picked={selected ? selected.has(keyOf(item)) : null}
                fresh={item.kind === 'board' && isFresh(item.board, seen, today)}
                onPress={openItem} onMore={(x) => { if (x.kind === 'board') setMenu(x); }} />
            ))}
          </View>
        );
      case 'failed':
        return (
          <View style={styles.notice} accessibilityRole="alert">
            <Text style={[styles.note, { flex: 1 }]}>지난 러너리즈를 불러오지 못했어요</Text>
            <Pressable onPress={loadMore} accessibilityRole="button" style={styles.retry}><Text style={styles.retryText}>다시 시도</Text></Pressable>
          </View>
        );
      case 'end':
        return more
          ? <ActivityIndicator color={Colors.textMuted} style={styles.end} accessibilityLabel="지난 러너리즈 불러오는 중" />
          : <Text style={[styles.end, styles.endText]}>여기가 첫 기록이에요</Text>;
    }
  };

  return (
    <View style={styles.screen}>
      <View style={[styles.screen, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]}>
        {intro ? (
          <View style={styles.introScreen}>
            {title}
            {notice}
            <View style={styles.intro}>
              <SampleArt rows={RUN_SAMPLE} width={150} height={206} />
              <Text lineBreakStrategyIOS="hangul-word" style={styles.introText}>{INTRO}</Text>
              <View style={styles.introButton}>
                {loggedOut ? <BigButton title="로그인하고 시작하기" onPress={() => router.push('/account/login')} />
                  : <BigButton title="새로 시작" onPress={() => withLogin(() => setCreating(true))} />}
              </View>
            </View>
          </View>
        ) : (
          <FlatList
            data={rows}
            keyExtractor={(row) => ('key' in row ? row.key : row.type)}
            renderItem={renderRow}
            // 내려가며 고르는 동안에도 `취소`가 보이게 제목 줄을 위에 붙인다
            stickyHeaderIndices={rows.length > 0 ? STICKY : undefined}
            contentContainerStyle={styles.list}
            showsVerticalScrollIndicator={false}
            onEndReached={more ? loadMore : undefined}
            onEndReachedThreshold={0.6}
            initialNumToRender={6} windowSize={7}
            ListHeaderComponent={
              <View style={styles.header}>
                {title}
                {notice}
                {!error && slow && <Text style={styles.note}>불러오는 중</Text>}
                {!known && !error && <Blank />}
                {ongoing.length > 0 && (
                  <View>
                    <View style={styles.ongoingHead}><Head title="진행 중" count={ongoing.length} /></View>
                    <View style={styles.card}>
                      {ongoing.map((b, i) => <OngoingRow key={b.id} board={b} today={today} token={token ?? null} line={i > 0} />)}
                    </View>
                  </View>
                )}
              </View>
            }
          />
        )}
        {!intro && !selecting && <CreateFab />}
      </View>

      {selected && <SelectBar count={selected.size} onDelete={() => remove(items.filter((x) => selected.has(keyOf(x))))} />}
      <CreateSheet visible={creating} onClose={() => setCreating(false)}
        onCreated={(board, next) => { setCreating(false); openCreated(board, next); }} />
      <BottomSheet visible={!!menu} onClose={() => setMenu(null)}>
        <Text numberOfLines={1} style={styles.menuTitle}>{menu ? boardName(menu.board, today) : ''}</Text>
        <View>
          <MenuRow title="이름 바꾸기" onPress={() => { setRenaming(menu); setMenu(null); }} />
          <MenuRow title="내 목록에서 삭제" danger onPress={() => { if (menu) remove([menu]); setMenu(null); }} />
        </View>
      </BottomSheet>
      {renaming && (
        <RenameDialog key={renaming.id} initial={boardName(renaming.board, today)} onClose={() => setRenaming(null)}
          onSave={async (name) => {
            const b = await renameBoard(renaming.id, name);
            tellBoardChange({ id: renaming.id, type: 'name', name: b.name });
            setRenaming(null);
          }} />
      )}
    </View>
  );
}

function Head({ title, count }: { title: string; count: number | null }) {
  return (
    <Text accessibilityRole="header" accessibilityLabel={count === null ? title : `${title}, ${count}개`} style={styles.headText}>
      {title}{count !== null && <Text style={styles.headCount}>  {count}개</Text>}
    </Text>
  );
}

function OngoingRow({ board, today, token, line }: { board: BoardSummary; today: string; token: string | null; line: boolean }) {
  const name = boardName(board, today);
  return (
    <View style={[styles.row, line && styles.line]}>
      <Pressable onPress={() => router.push(`/drawing/${board.id}`)} accessibilityRole="button" style={({ pressed }) => [styles.rowMain, pressed && styles.pressed]}>
        <ThumbStack thumbs={board.thumbs} width={52} height={72} radius={12} token={token} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text numberOfLines={1} style={styles.name}>{name}</Text>
          <Text numberOfLines={2} lineBreakStrategyIOS="hangul-word" style={styles.note}>{cardText(board, today)}</Text>
        </View>
        {!isMyTurn(board, today) && (board.newCheers
          ? <Text style={styles.cheer}>새 응원 {board.newCheers}</Text>
          : <SymbolView name="chevron.right" size={16} weight="semibold" tintColor={Colors.textMuted} />)}
      </Pressable>
      {isMyTurn(board, today) && <SoftButton title="올리기" label={`${name}에 내 러닝 올리기`} onPress={() => goUpload(board.id)} />}
    </View>
  );
}

/** 응답을 기다리는 동안의 빈 자리. 줄 모양만 있고 글자는 없다. */
function Blank() {
  return (
    <View style={styles.card} accessible accessibilityLabel="러너리즈 불러오는 중">
      {[0, 1].map((i) => (
        <View key={i} style={[styles.row, i > 0 && styles.line]}>
          <View style={styles.blankThumb} />
          <View style={{ flex: 1, gap: 10 }}><View style={styles.blankLine} /><View style={[styles.blankLine, { width: '45%' }]} /></View>
        </View>
      ))}
    </View>
  );
}

/** 머리말 다음 줄(지난 러너리즈)이 화면 위에 붙는다. */
const STICKY = [1];

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  list: { paddingHorizontal: PAD, paddingBottom: FAB_SPACE },
  header: { gap: 12 },
  pressed: { opacity: 0.6 },
  paste: { height: 44, flexDirection: 'row', alignItems: 'center', gap: 6 },
  pasteText: { fontFamily: Fonts.sans, fontSize: FontSize.body, color: Colors.textMuted },
  introScreen: { flex: 1, paddingHorizontal: PAD },
  intro: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 22, paddingBottom: 24 },
  introText: { fontFamily: Fonts.sansBold, fontSize: FontSize.name, lineHeight: 27, color: Colors.text, textAlign: 'center', maxWidth: 210 },
  introButton: { alignSelf: 'stretch' },
  ongoingHead: { minHeight: 44, justifyContent: 'center' },
  headText: { flexShrink: 1, fontFamily: Fonts.sansBold, fontSize: FontSize.group, color: Colors.text },
  headCount: { fontFamily: Fonts.sans, fontSize: FontSize.body, color: Colors.textMuted },
  card: { borderRadius: Radius.card, paddingHorizontal: 14, paddingVertical: 3, backgroundColor: Colors.bgCard },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11 },
  line: { borderTopWidth: 1, borderTopColor: Colors.border },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 14 },
  name: { fontFamily: Fonts.sansBold, fontSize: FontSize.name, lineHeight: 24, color: Colors.text },
  note: { fontFamily: Fonts.sans, fontSize: FontSize.note, lineHeight: 20, color: Colors.textMuted },
  cheer: {
    overflow: 'hidden', borderRadius: 14, paddingHorizontal: 11, paddingVertical: 6, backgroundColor: Colors.accentSoft,
    fontFamily: Fonts.sansBold, fontSize: FontSize.note, color: Colors.accentSoftText,
  },
  pastHead: {
    // 위 여백을 margin으로 주면 붙었을 때 그 틈으로 목록이 비친다
    minHeight: 58, paddingTop: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12,
    marginHorizontal: -PAD, paddingHorizontal: PAD, backgroundColor: Colors.bg,
  },
  select: { height: 48, justifyContent: 'center', paddingLeft: 16 },
  selectText: { fontFamily: Fonts.sans, fontSize: FontSize.body, color: Colors.textMuted },
  pair: { flexDirection: 'row', gap: GAP, paddingTop: 4, paddingBottom: 14 },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  retry: { minHeight: 44, justifyContent: 'center' },
  retryText: { fontFamily: Fonts.sansBold, fontSize: FontSize.body, color: Colors.accentSoftText },
  end: { paddingVertical: 18 },
  endText: { fontFamily: Fonts.sans, fontSize: FontSize.note, color: Colors.textMuted, textAlign: 'center' },
  blankThumb: { width: 52, height: 72, borderRadius: 12, backgroundColor: 'rgba(237,241,245,0.06)' },
  blankLine: { width: '70%', height: 15, borderRadius: 8, backgroundColor: 'rgba(237,241,245,0.06)' },
  menuTitle: { fontFamily: Fonts.sansBold, fontSize: FontSize.name, color: Colors.text },
});
