import { act, createElement, useEffect } from 'react';
import { create, type ReactTestRenderer } from 'react-test-renderer';

import { useStillImage } from './use-still-image';

jest.mock('../../modules/route-renderer/src/RouteRendererModule', () => ({ __esModule: true, default: { extractLastFrame: jest.fn() } }));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// FRD: export-and-share §1-1 영상과 사진
const extract = jest.fn();
let getStill: () => Promise<string>;
function Harness({ path }: { path?: string }) {
  const value = useStillImage(path, extract);
  useEffect(() => { getStill = value; }, [value]);
  return null;
}
let renderer: ReactTestRenderer;
beforeEach(async () => {
  extract.mockReset().mockImplementation(async (path: string) => `${path}.jpg`);
  await act(async () => { renderer = create(createElement(Harness, { path: 'file:///a.mp4' })); });
});
afterEach(async () => { await act(async () => renderer.unmount()); });

it('같은 영상이면 한 번만 꺼낸다', async () => {
  await expect(getStill()).resolves.toBe('file:///a.mp4.jpg');
  await expect(getStill()).resolves.toBe('file:///a.mp4.jpg');
  expect(extract).toHaveBeenCalledTimes(1);
});

it('실패하면 다음 요청에서 다시 꺼낸다', async () => {
  extract.mockRejectedValueOnce(new Error('busy'));
  await expect(getStill()).rejects.toThrow('busy');
  await expect(getStill()).resolves.toBe('file:///a.mp4.jpg');
  expect(extract).toHaveBeenCalledTimes(2);
});

it('영상이 바뀌면 새 영상에서 꺼내고, 영상이 없으면 실패한다', async () => {
  await getStill();
  await act(async () => { renderer.update(createElement(Harness, { path: 'file:///b.mp4' })); });
  await expect(getStill()).resolves.toBe('file:///b.mp4.jpg');
  await act(async () => { renderer.update(createElement(Harness, {})); });
  await expect(getStill()).rejects.toThrow();
});
