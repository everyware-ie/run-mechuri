import { router } from 'expo-router';

import { startFromHome } from '@/lib/navigation';
import { getPendingInvite } from '@/lib/pending-invite';
import { syncPush } from '@/lib/push';

/** 로그인이나 가입을 마친 뒤. 초대에서 왔으면 초대 화면을 다시 열어 이어서 함께한다(합동 그리기 FRD §3). */
export async function goAfterLogin() {
  void syncPush();
  const invite = await getPendingInvite();
  // 초대에서 왔으면 뒤로 갔을 때 러너리즈 탭이다(home-running-tabs §4)
  startFromHome(invite ? '/runaries' : '/');
  if (invite) router.push(`/drawing/invite/${invite.id}`);
}
