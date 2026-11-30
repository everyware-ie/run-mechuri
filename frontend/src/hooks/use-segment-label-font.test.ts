import { loadSegmentLabelTypeface, onSegmentLabelTypeface, resetSegmentLabelTypefaceForTest } from './use-segment-label-font';

// jest.mock은 import보다 먼저 적용된다(babel-jest가 끌어올림).
const mockLoadData = jest.fn();
jest.mock('@shopify/react-native-skia', () => ({
  loadData: (...args: unknown[]) => mockLoadData(...args),
  Skia: { Typeface: { MakeFreeTypeFaceFromData: jest.fn() }, Font: jest.fn() },
}));

describe('구간 점등 km 글자 글꼴', () => {
  beforeEach(() => {
    mockLoadData.mockReset();
    resetSegmentLabelTypefaceForTest();
  });

  test('여러 썸네일이 동시에 요청해도 글꼴 파일은 한 번만 읽는다', async () => {
    const face = { id: 'pretendard-bold' };
    mockLoadData.mockResolvedValue(face);
    const results = await Promise.all([loadSegmentLabelTypeface(), loadSegmentLabelTypeface(), loadSegmentLabelTypeface()]);
    expect(mockLoadData).toHaveBeenCalledTimes(1);
    expect(results).toEqual([face, face, face]);
    await loadSegmentLabelTypeface();
    expect(mockLoadData).toHaveBeenCalledTimes(1);
  });

  test('읽기에 실패하면 다음 요청에서 다시 읽는다', async () => {
    mockLoadData.mockRejectedValueOnce(new Error('asset missing')).mockResolvedValueOnce({ id: 'face' });
    await expect(loadSegmentLabelTypeface()).resolves.toBeNull();
    await expect(loadSegmentLabelTypeface()).resolves.toEqual({ id: 'face' });
    expect(mockLoadData).toHaveBeenCalledTimes(2);
  });

  test('첫 읽기가 실패해 기다리던 화면도 나중에 읽힌 글꼴을 받는다', async () => {
    const waiting = jest.fn();
    const unsubscribe = onSegmentLabelTypeface(waiting);
    mockLoadData.mockRejectedValueOnce(new Error('asset missing')).mockResolvedValueOnce({ id: 'face' });
    await loadSegmentLabelTypeface();
    expect(waiting).not.toHaveBeenCalled();
    await loadSegmentLabelTypeface();
    expect(waiting).toHaveBeenCalledWith({ id: 'face' });
    unsubscribe();
  });
});
