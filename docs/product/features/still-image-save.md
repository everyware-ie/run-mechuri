# 사진으로 저장·공유, 저장 알림, 보관함 결과물 정리

- FRD: [내보내기·공유·저장](../../specs/frd/export-and-share.md) §1-1 영상과 사진, §3-3 사진을 골랐으면, §4-1 고른 형식으로 저장한다, §4-4 저장한 뒤 알림 / [홈과 보관함](../../specs/frd/home-and-library.md) §2-2 결과물에서 할 수 있는 것 / [공통 규칙](../../specs/frd/common-rules.md) §9 알림 (토스트)
- 결정: [결과물을 사진으로도 보낸다, 보관함 결과물 버튼 정리](../../decisions/2026-12-05-photo-save-and-library-actions.md)
- 시안: [사진으로 저장 시안](https://claude.ai/artifact/VMPgLunjvrX1A19V7qhBc1)
- 개선 기록: [2026-12-05 사진으로 저장](../../changes/2026-12-05-still-image-save.md)
- 구현 상태: 진행 중 (2026-12-05 현수 FRD 확인)

## 구현 노트

### 완성 장면 사진

- 저장된 mp4의 마지막 장면을 `AVAssetImageGenerator`로 꺼낸다(`RouteRenderer.extractLastFrame`). 다시 그리지 않으니 예전 결과물에도 쓰이고, 영상과 그림이 어긋나지 않는다
- 영상 끝 3초는 정지 장면이라 인코더가 같은 그림을 여러 번 다듬은 뒤다. 마지막 장면의 화질이 영상 중간보다 낫다
- 꺼낸 사진은 `Caches/still-images/`에 jpg로 둔다. 같은 영상이면 다시 꺼내지 않는다. 캐시라 기기 백업에 들어가지 않는다

### 인스타 스토리

- 사진을 고르면 `InstagramStoryShare.shareImageToStory`로 `backgroundImage`에 사진만 실어 보낸다

### 화면

- 공용 하단 토스트 `src/components/toast.tsx`: 공통 규칙 §9. 3초, 버튼이 있으면 5초. 아래로 끌면 닫힌다
- 영상·사진 전환 `src/components/export-format-toggle.tsx`를 공유 화면과 보관함 결과물에서 같이 쓴다
- 저장과 공유는 `useSaveToPhotos`, `useInstagramShare`가 고른 형식을 받는다

## 어긋남 기록

없음
