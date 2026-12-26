import { kakaoInviteId } from '@/lib/invite-share';

// FRD: docs/specs/frd/group-drawing.md §3 보내는 것. 카카오톡 카드에서 연 주소를 초대받은 화면으로 바꾼다. 나머지는 그대로 연다.
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  const id = kakaoInviteId(path);
  return id ? `/drawing/invite/${id}` : path;
}
