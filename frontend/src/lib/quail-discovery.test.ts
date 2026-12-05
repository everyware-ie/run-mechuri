import AsyncStorage from '@react-native-async-storage/async-storage';

import { discoverQuail, quailUnlocked, type QuailSource } from './quail-discovery';

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

beforeEach(() => AsyncStorage.clear());

it.each<QuailSource>(['diary', 'hill'])('%s에서 시작해도 두 장소를 한 번씩 찾아야 해금된다', async first => {
  const second = first === 'diary' ? 'hill' : 'diary';
  expect(await quailUnlocked()).toBe(false);
  expect(await discoverQuail(first)).toBe('first');
  expect(await discoverQuail(first)).toBe('repeat');
  expect(await quailUnlocked()).toBe(false);
  expect(await discoverQuail(second)).toBe('unlocked');
  expect(await quailUnlocked()).toBe(true);
  expect(await discoverQuail(second)).toBe('complete');
});

it('두 장소의 저장이 겹쳐도 발견 하나가 덮이지 않는다', async () => {
  await expect(Promise.all([discoverQuail('diary'), discoverQuail('hill')])).resolves.toEqual(['first', 'unlocked']);
  await expect(quailUnlocked()).resolves.toBe(true);
});

it('저장 오류 뒤 다시 발견할 수 있다', async () => {
  jest.mocked(AsyncStorage.setItem).mockRejectedValueOnce(new Error('write failed'));
  await expect(discoverQuail('diary')).rejects.toThrow('write failed');
  await expect(quailUnlocked()).resolves.toBe(false);
  await expect(discoverQuail('diary')).resolves.toBe('first');
});
