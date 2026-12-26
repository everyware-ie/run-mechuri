import { Share } from 'react-native';

import { redirectSystemPath } from '../app/+native-intent';
import { kakaoInviteId, shareInvite } from './invite-share';
import { inviteMessage } from './runaries';

// FRD: group-drawing §3 보내는 것
let mockKakao = true;
let mockTalk = true;
jest.mock('@/lib/account', () => ({ initKakao: async () => mockKakao }));
jest.mock('expo-asset', () => ({ Asset: { fromModule: () => ({ downloadAsync: async () => ({ localUri: 'file:///card.jpg', uri: 'x' }) }) } }));
const mockUpload = jest.fn();
const mockFeed = jest.fn(async (_: unknown) => {});
jest.mock('@react-native-kakao/share', () => ({
  isKakaoTalkSharingAvailable: async () => mockTalk, uploadImage: (a: unknown) => mockUpload(a), shareFeedTemplate: (a: unknown) => mockFeed(a),
}));
const invite = { id: 'b-1', name: '한강 러너들', startDate: '2026-12-20', endDate: '2026-12-26' };
const today = '2026-12-22';
const share = jest.spyOn(Share, 'share');

beforeEach(() => {
  mockKakao = true; mockTalk = true;
  jest.clearAllMocks();
  mockUpload.mockResolvedValue({ infos: { original: { url: 'https://k/card.jpg', width: 1200, height: 900 } } });
  share.mockResolvedValue({ action: Share.sharedAction });
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

// 올린 그림은 앱을 켜 둔 동안 기억하므로 카드를 보내는 테스트를 뒤에 둔다
test.each([
  ['카카오 앱 키가 없으면', () => { mockKakao = false; }],
  ['카카오톡이 없으면', () => { mockTalk = false; }],
  ['그림을 올리지 못하면', () => { mockUpload.mockRejectedValue(new Error('offline')); }],
])('%s iOS 공유 창으로 같은 초대를 보낸다', async (_, prepare) => {
  prepare();
  expect(await shareInvite(invite, today)).toBe(true);
  expect(share).toHaveBeenCalledWith({ message: inviteMessage(invite, today) });
  expect(mockFeed).not.toHaveBeenCalled();
  share.mockResolvedValue({ action: Share.dismissedAction });
  expect(await shareInvite(invite, today)).toBe(false);
});
test('그림, 제목, 소개, 이름과 기간, 초대 보기 버튼이 있는 카드를 보내고 그림은 한 번만 올린다', async () => {
  expect(await shareInvite(invite, today)).toBe(true);
  const link = { iosExecutionParams: { invite: 'b-1' }, androidExecutionParams: { invite: 'b-1' } };
  expect(mockFeed).toHaveBeenCalledWith({
    useWebBrowserIfKakaoTalkNotAvailable: false,
    template: {
      content: {
        title: '러너리즈 초대가 왔어요', description: '친구들과 뛴 길을 한 장에 모으는 러닝 다이어리\n한강 러너들 · 12월 20일 ~ 26일',
        imageUrl: 'https://k/card.jpg', imageWidth: 1200, imageHeight: 900, link,
      },
      buttons: [{ title: '초대 보기', link }],
    },
  });
  await shareInvite(invite, today);
  expect(share).not.toHaveBeenCalled();
  expect(mockUpload).toHaveBeenCalledTimes(1);
});
test('카드에서 연 주소만 초대받은 화면으로 바꾼다', () => {
  expect(kakaoInviteId('kakao12ab://kakaolink?invite=b-1')).toBe('b-1');
  expect(kakaoInviteId('kakao12ab://kakaolink?a=1&invite=b-1&c=2')).toBe('b-1');
  for (const other of ['kakao12ab://oauth?code=1', 'runary://drawing/invite/b-1', 'kakao12ab://kakaolink', 'https://x.com/kakaolink?invite=b']) expect(kakaoInviteId(other)).toBeNull();
  expect(redirectSystemPath({ path: 'kakao12ab://kakaolink?invite=b-1', initial: true })).toBe('/drawing/invite/b-1');
  expect(redirectSystemPath({ path: 'runary://drawing/invite/b-1', initial: false })).toBe('runary://drawing/invite/b-1');
});
