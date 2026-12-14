import type { ToastContent } from '@/components/toast';
import type { SaveNotice } from '@/hooks/use-save-to-photos';

// FRD: export-and-share §4-4 저장한 뒤 알림
export function saveNoticeToast(notice: SaveNotice | null, openPermissions: () => void): ToastContent | null {
  if (!notice) return null;
  const what = notice.format === 'photo' ? '사진' : '영상';
  switch (notice.kind) {
    case 'saved':
      return { key: notice.key, title: `${what}을 저장했어요`, message: '사진 앱에서 볼 수 있어요', thumbnail: notice.thumbnail, icon: 'check' };
    case 'denied':
      return { key: notice.key, title: '사진 저장 권한이 필요해요', icon: 'alert', actionLabel: '설정', onAction: openPermissions };
    case 'failed':
      return { key: notice.key, title: '저장하지 못했어요', message: '저장 버튼을 다시 눌러 주세요', icon: 'alert' };
  }
}
