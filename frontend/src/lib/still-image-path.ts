// FRD: export-and-share §1-1 영상과 사진
// 완성 장면 사진이 놓이는 자리. 네이티브 StillFrame.extractLast와 같은 이름 규칙이다:
// Caches/still-images/<영상 파일 이름에서 확장자를 뺀 것>-last.jpg
export function stillImagePathFor(videoPath: string, cacheDirectory: string | null | undefined): string | null {
  if (!cacheDirectory) return null;
  const name = videoPath.split('/').pop()?.replace(/\.[^.]*$/, '');
  if (!name) return null;
  return `${cacheDirectory}still-images/${name}-last.jpg`;
}
