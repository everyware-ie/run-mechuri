import { router } from 'expo-router';

import type { CreatedNext } from '@/components/create-sheet';
import { accountEnabled, isLoggedIn } from '@/lib/account';
import type { BoardView } from '@/lib/drawing';

// 홈의 내 차례 한 줄, 러너리즈 탭, `+` 버튼이 함께 쓰는 이동

/** 러너리즈는 로그인해야 쓴다. "나중에 하기"로 넘어온 실행이면 로그인 수단 선택으로 보낸다. */
export function withLogin(go: () => void) {
  if (accountEnabled && !isLoggedIn()) router.push('/account/login');
  else go();
}

/** 그 러너리즈의 올리기로 바로 간다. 올리지 않고 뒤로 가면 모인 화면이 나온다. 몇 번째 칸인지는 서버가 정한다. */
export function goUpload(id: string) {
  router.push(`/drawing/${id}`);
  router.push({ pathname: '/drawing/pick', params: { id } });
}

/** 러너리즈를 만든 뒤 고른 다음 화면으로. */
export function openCreated(board: BoardView, next: CreatedNext) {
  router.push({ pathname: '/drawing/[id]', params: { id: board.id, ...(next === 'copied' ? { copied: '1' } : {}) } });
  if (next === 'pick') router.push({ pathname: '/drawing/pick', params: { id: board.id } });
}
