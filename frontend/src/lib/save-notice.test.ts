import { saveNoticeToast } from './save-notice';

// FRD: export-and-share §4-4 저장한 뒤 알림
const open = jest.fn();

it('알림이 없으면 토스트도 없다', () => {
  expect(saveNoticeToast(null, open)).toBeNull();
});

it('저장한 형식에 맞춰 문구를 쓰고 썸네일을 넘긴다', () => {
  expect(saveNoticeToast({ key: 1, kind: 'saved', format: 'photo', thumbnail: 'file:///still.jpg' }, open)).toEqual({
    key: 1, title: '사진을 저장했어요', message: '사진 앱에서 볼 수 있어요', thumbnail: 'file:///still.jpg', icon: 'check',
  });
  expect(saveNoticeToast({ key: 2, kind: 'saved', format: 'video' }, open)).toMatchObject({ title: '영상을 저장했어요' });
});

it('권한 거부는 설정으로 가는 버튼을 붙이고, 실패는 다시 누르라고 알린다', () => {
  const denied = saveNoticeToast({ key: 3, kind: 'denied', format: 'photo' }, open);
  expect(denied).toMatchObject({ title: '사진 저장 권한이 필요해요', actionLabel: '설정', icon: 'alert' });
  denied?.onAction?.();
  expect(open).toHaveBeenCalledTimes(1);
  expect(saveNoticeToast({ key: 4, kind: 'failed', format: 'video' }, open)).toMatchObject({
    title: '저장하지 못했어요', message: '저장 버튼을 다시 눌러 주세요', icon: 'alert',
  });
});
