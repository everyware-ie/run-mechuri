// FRD: docs/specs/frd/group-drawing.md §1 진입, §7 이름 바꾸기와 나가기, §10 숨기기, §15 응원
// 한 화면에서 바꾼 것을 뒤에 깔린 화면(홈, 러너리즈 탭, 모인 화면)이 서버를 다시 부르기 전에 바로 보이게 한다.

export type BoardChange = { id: string } & (
  | { type: 'name'; name: string | null }
  | { type: 'cheersSeen' }
  | { type: 'left' }
  /** 알림이 왔다. 새로 받아서 보인다 */
  | { type: 'news' }
  | { type: 'hidden'; slot: number; key?: string | null; name: string }
);

const listeners = new Set<(change: BoardChange) => void>();
export const tellBoardChange = (change: BoardChange) => listeners.forEach((l) => l(change));
export const onBoardChange = (listener: (change: BoardChange) => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
