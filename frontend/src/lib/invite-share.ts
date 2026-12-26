import { Asset } from 'expo-asset';
import { Share } from 'react-native';

import { initKakao } from '@/lib/account';
import { INTRO, inviteMessage, inviteName, type Period } from '@/lib/runaries';

// FRD: docs/specs/frd/group-drawing.md §3 보내는 것
// 그림은 scripts/make-invite-card.cjs가 만든다.

// 이 모듈이 없는 앱(이전 버전 바이너리)에서 함께 로드되지 않게 보낼 때만 불러온다(account.ts와 같다)
// eslint-disable-next-line @typescript-eslint/no-require-imports
const kakaoShare = () => require('@react-native-kakao/share') as typeof import('@react-native-kakao/share');

type Invite = Period & { id: string; name: string | null };

// 카카오 서버에 올린 그림의 주소. 앱을 켜 둔 동안 한 번만 올린다
let cardImage: Promise<{ url: string; width: number; height: number }> | null = null;
function uploadCard() {
  cardImage ??= (async () => {
    const asset = await Asset.fromModule(require('@/assets/images/invite-card.jpg')).downloadAsync();
    const { infos } = await kakaoShare().uploadImage({ imageUri: asset.localUri ?? asset.uri });
    return infos.original;
  })().catch((e) => { cardImage = null; throw e; });
  return cardImage;
}

/** 카카오톡이 없으면 false. */
async function sendKakaoCard(invite: Invite, today: string): Promise<boolean> {
  if (!(await initKakao())) return false;
  const { isKakaoTalkSharingAvailable, shareFeedTemplate } = kakaoShare();
  if (!(await isKakaoTalkSharingAvailable())) return false;
  const image = await uploadCard();
  const params = { invite: invite.id };
  const link = { iosExecutionParams: params, androidExecutionParams: params };
  await shareFeedTemplate({
    useWebBrowserIfKakaoTalkNotAvailable: false,
    template: {
      content: {
        title: '러너리즈 초대가 왔어요', description: `${INTRO}\n${inviteName(invite, today)}`,
        imageUrl: image.url, imageWidth: image.width, imageHeight: image.height, link,
      },
      buttons: [{ title: '초대 보기', link }],
    },
  });
  return true;
}

/** 카카오톡 카드로 보낸다. 카카오톡이 없거나 열지 못하면 iOS 공유 창으로 같은 초대를 보낸다. 보냈거나 카카오톡으로 넘어갔으면 true. */
export async function shareInvite(invite: Invite, today: string): Promise<boolean> {
  try {
    if (await sendKakaoCard(invite, today)) return true;
  } catch (e) {
    console.warn('[invite] kakao share failed', e);
  }
  const result = await Share.share({ message: inviteMessage(invite, today) }).catch(() => null);
  return result?.action === Share.sharedAction;
}

/** 카드의 버튼은 `kakao<앱 키>://kakaolink?invite=<id>`로 앱을 연다. 그 초대의 id, 아니면 null. */
export const kakaoInviteId = (url: string): string | null =>
  /^kakao[0-9a-z]+:\/\/kakaolink\/?\?(?:[^#]*&)?invite=([\w-]+)/i.exec(url)?.[1] ?? null;
