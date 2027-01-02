import { act } from 'react';
import { create, type ReactTestRenderer } from 'react-test-renderer';
import { AppState, type AppStateStatus } from 'react-native';

import { HomeToast } from './home-toast';
import { deleteState, requestDelete, undoDelete } from '@/lib/pending-delete';

// FRD: group-drawing §1 삭제와 되돌리기
jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: async () => null, setItem: async () => {}, removeItem: async () => {} }));
jest.mock('@/components/toast', () => ({ BottomToast: () => null }));
const mockVideo = jest.fn(async (_id: string) => {});
const mockBoard = jest.fn(async (_id: string) => {});
jest.mock('@/lib/results-store', () => ({ deleteResult: (id: string) => mockVideo(id) }));
jest.mock('@/lib/drawing', () => ({ removeFromList: (id: string) => mockBoard(id), DrawingError: class extends Error {} }));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { BottomToast } = jest.requireMock('@/components/toast');
let renderer: ReactTestRenderer;
let leave: (value: AppStateStatus) => void;
const onHideNotice = jest.fn();
const notice = { key: -1, title: '복사한 초대가 없어요' };
const view = (props: Partial<Parameters<typeof HomeToast>[0]> = {}) => <HomeToast ready visible notice={null} onHideNotice={onHideNotice} {...props} />;
const toast = () => renderer.root.findByType(BottomToast).props;
beforeEach(async () => {
  jest.clearAllMocks();
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, callback) => { leave = callback; return { remove: jest.fn() }; });
  await act(async () => { renderer = create(view({ notice })); });
});
afterEach(async () => { await act(async () => { undoDelete(); renderer.unmount(); }); jest.restoreAllMocks(); });

it('삭제는 알림보다 먼저 보이고, 되돌리면 지우지 않는다', async () => {
  expect(toast().toast.title).toBe('복사한 초대가 없어요');
  await act(async () => { requestDelete([{ kind: 'video', id: 'v1' }, { kind: 'video', id: 'v2' }]); });
  expect(toast().toast).toMatchObject({ title: '영상 2개 삭제됨', actionLabel: '되돌리기' });
  await act(async () => { toast().toast.onAction(); });
  expect(deleteState().pending).toBeNull();
  expect(mockVideo).not.toHaveBeenCalled();
});

it('토스트가 닫히면 그때 실제로 지운다', async () => {
  await act(async () => { requestDelete([{ kind: 'board', id: 'b1' }]); });
  expect(toast().toast.title).toBe('내 목록에서 1개 삭제됨');
  await act(async () => { toast().onHide(toast().toast.key); });
  expect(mockBoard).toHaveBeenCalledWith('b1');
  expect(deleteState().pending).toBeNull();
});

it('다른 탭에 있으면 보이지 않을 뿐 되돌릴 시간은 이어지고, 앱을 벗어나면 지운다', async () => {
  await act(async () => { requestDelete([{ kind: 'video', id: 'v1' }]); });
  await act(async () => { renderer.update(view({ visible: false })); });
  expect(toast().toast.title).toBe('영상 1개 삭제됨');
  expect(mockVideo).not.toHaveBeenCalled();
  await act(async () => { leave('background'); });
  expect(mockVideo).toHaveBeenCalledWith('v1');
});
