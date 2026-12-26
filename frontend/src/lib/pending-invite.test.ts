import { clearPendingInvite, getPendingInvite, savePendingInvite } from './pending-invite';

const mockStore = new Map<string, string>();
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: async (k: string) => mockStore.get(k) ?? null,
  setItem: async (k: string, v: string) => { mockStore.set(k, v); },
  removeItem: async (k: string) => { mockStore.delete(k); },
}));

it('로그인하기 전에 누른 초대를 하루 동안 기억한다 (FRD §3)', async () => {
  const at = Date.parse('2026-12-26T03:00:00Z');
  await savePendingInvite({ id: 'b1', title: '한강 러너들' }, at);
  expect(await getPendingInvite(at + 86_400_000)).toEqual({ id: 'b1', title: '한강 러너들' });
  expect(await getPendingInvite(at + 86_400_001)).toBeNull();
  await clearPendingInvite();
  expect(await getPendingInvite(at)).toBeNull();
});
it('깨진 글이면 없는 것으로 본다', async () => {
  mockStore.set('drawing.pendingInvite.v1', '{');
  expect(await getPendingInvite()).toBeNull();
});
