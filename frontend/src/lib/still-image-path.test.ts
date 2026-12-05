import { stillImagePathFor } from './still-image-path';

it('네이티브와 같은 이름으로 완성 장면 사진 자리를 만든다', () => {
  expect(stillImagePathFor('file:///Documents/clips/mechuri-run_1-123.mp4', 'file:///Library/Caches/'))
    .toBe('file:///Library/Caches/still-images/mechuri-run_1-123-last.jpg');
});

it('캐시 폴더나 파일 이름이 없으면 자리를 만들지 않는다', () => {
  expect(stillImagePathFor('file:///Documents/clips/a.mp4', null)).toBeNull();
  expect(stillImagePathFor('file:///Documents/clips/', 'file:///Library/Caches/')).toBeNull();
});
