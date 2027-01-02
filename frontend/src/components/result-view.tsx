import { useState, type ReactNode } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ExportFormatToggle } from '@/components/export-format-toggle';
import { InstagramMissingSheet } from '@/components/instagram-missing-sheet';
import { openAppPermissions } from '@/components/internal-run-entry';
import { PopoverMenu, type MenuItem } from '@/components/popover-menu';
import { ResultVideoPreview } from '@/components/result-video-preview';
import { RouteThumbnail } from '@/components/route-thumbnail';
import { HeaderMore, ScreenHeader } from '@/components/screen-header';
import { ShareRow } from '@/components/share-row';
import { TimedHint } from '@/components/timed-hint';
import { BottomToast } from '@/components/toast';
import { DEFAULT_BACKGROUNDS, defaultBackgroundForPath } from '@/constants/default-backgrounds';
import { Colors, FontSize, Fonts, Spacing } from '@/constants/theme';
import { useInstagramShare } from '@/hooks/use-instagram-share';
import { useSaveToPhotos } from '@/hooks/use-save-to-photos';
import { useStillImage, type ExportFormat } from '@/hooks/use-still-image';
import type { SavedResult } from '@/lib/results-store';
import { dayText, runDay, weekdayOf } from '@/lib/runaries';
import { isSampleRun } from '@/lib/sample-run';
import { saveNoticeToast } from '@/lib/save-notice';

// FRD: docs/specs/frd/home-and-library.md §2-2 결과물에서 할 수 있는 것, export-and-share.md §1-1 영상과 사진
// 결과물 화면과 영상을 만들고 난 직후 화면이 같이 쓴다. 위 한 줄, 미리보기, 재생 한 줄, 공유 한 줄이고
// 다른 것은 위 한 줄의 왼쪽과 오른쪽뿐이다. 미리보기가 나머지 줄을 뺀 높이를 다 쓴다.

export type ResultLook = Pick<SavedResult, 'run' | 'track' | 'preset' | 'routeStyle' | 'handDrawing' | 'transform' | 'smoothOptions' | 'stampConfig' | 'backgroundImagePath' | 'outputPath'>;

const BOTTOM = 12;
/** 공유 한 줄의 높이 */
const SHARE_ROW = 58;

export function ResultView({ result, onBack, right, menu, hint, onHintDone, onShared }: {
  result: ResultLook;
  onBack?: () => void;
  right?: ReactNode;
  /** 오른쪽 위 `⋯` 안에 들어갈 것. right 대신 쓴다 */
  menu?: MenuItem[];
  /** 만들고 난 직후 미리보기 위에 2초 보이는 안내 */
  hint?: string | null;
  onHintDone?: () => void;
  onShared?: () => void;
}) {
  const { run, outputPath, backgroundImagePath } = result;
  // §1-1: 들어올 때마다 영상에서 시작한다.
  const [format, setFormat] = useState<ExportFormat>('video');
  const [menuOpen, setMenuOpen] = useState(false);
  const [noInstagram, setNoInstagram] = useState(false);
  const stillImage = useStillImage(outputPath);
  const { saving, notice, dismissNotice, saveToPhotos } = useSaveToPhotos(outputPath, undefined, stillImage);
  const { sharing, share } = useInstagramShare({
    outputPath, backgroundImagePath, format, stillImage, onUnavailable: () => setNoInstagram(true), onShared,
  });
  const day = runDay(run.date);

  return (
    <View style={styles.screen}>
      <SafeAreaView style={styles.safeArea}>
        <ScreenHeader onBack={onBack} center={<ExportFormatToggle value={format} onChange={setFormat} />}
          right={menu ? <HeaderMore onPress={() => setMenuOpen(true)} /> : right} />
        <View style={styles.body}>
          <ResultVideoPreview key={outputPath} uri={outputPath} photo={format === 'photo'}
            backdrop={<Backdrop key={backgroundImagePath} path={backgroundImagePath} />}
            overlay={hint ? <TimedHint key={hint} text={hint} style={styles.hint} onDone={() => onHintDone?.()} /> : undefined}
            meta={(
              <Text numberOfLines={1} style={styles.distance}>
                {(run.distanceMeters / 1000).toFixed(2)}km
                <Text style={styles.day}>{`  ${isSampleRun(run) ? '샘플 기록 · ' : ''}${dayText(day)} ${'일월화수목금토'[weekdayOf(day)]}`}</Text>
              </Text>
            )}>
            {({ width, height }) => (
              <RouteThumbnail points={result.track.coordinates} preset={result.preset} routeStyle={result.routeStyle} handDrawing={result.handDrawing}
                transform={result.transform} smoothOptions={result.smoothOptions} run={run} stampConfig={result.stampConfig}
                backgroundImagePath={backgroundImagePath} framing="canvas" size={width} height={height} />
            )}
          </ResultVideoPreview>
          <ShareRow title="인스타그램 스토리로 공유" sharing={sharing} saving={saving} saved={notice?.kind === 'saved'}
            saveLabel={saving ? '기기에 저장 중' : format === 'photo' ? '사진을 기기에 저장' : '영상을 기기에 저장'}
            onShare={() => { void share(); }} onSave={() => { void saveToPhotos(format); }} />
        </View>
      </SafeAreaView>
      <InstagramMissingSheet visible={noInstagram}
        description={format === 'photo' ? '대신 사진을 기기에 저장해서 나중에 올려주세요.' : '대신 기기에 저장해서 나중에 올려주세요.'}
        primaryLabel={format === 'photo' ? '사진 저장' : '기기에 저장'}
        onPrimary={() => { setNoInstagram(false); void saveToPhotos(format); }}
        onClose={() => setNoInstagram(false)} />
      <BottomToast toast={saveNoticeToast(notice, openAppPermissions)} onHide={dismissNotice} bottomOffset={BOTTOM + SHARE_ROW} />
      {menu && <PopoverMenu visible={menuOpen} items={menu} onClose={() => setMenuOpen(false)} />}
    </View>
  );
}

/** 9:16 좌우에 남는 자리. 같은 배경을 흐리고 어둡게 깔아 가운데 영상이 도드라지게 한다. */
function Backdrop({ path }: { path: string }) {
  const [failed, setFailed] = useState(false);
  const bundled = defaultBackgroundForPath(path);
  const source = bundled?.source ?? (failed ? DEFAULT_BACKGROUNDS[0].source : { uri: path.startsWith('/') ? `file://${path}` : path });
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" accessible={false}>
      <Image source={source} blurRadius={18} resizeMode="cover" onError={() => setFailed(true)} style={styles.backdrop} />
      <View style={styles.shade} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  safeArea: { flex: 1 },
  body: { flex: 1, paddingHorizontal: Spacing.md, paddingBottom: BOTTOM, gap: 11 },
  hint: { top: 14 },
  distance: { fontFamily: Fonts.sansBold, fontSize: FontSize.name, color: Colors.text },
  day: { fontFamily: Fonts.sans, fontSize: FontSize.note, color: Colors.textMuted },
  // 흐린 그림의 가장자리가 옅어져 보이지 않게 조금 키운다
  backdrop: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, width: '100%', height: '100%', transform: [{ scale: 1.12 }] },
  shade: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(11,13,16,0.28)' },
});
