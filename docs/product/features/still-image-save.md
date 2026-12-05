# 사진으로 저장·공유, 저장 알림, 보관함 결과물 정리

- FRD: [내보내기·공유·저장](../../specs/frd/export-and-share.md) §1-1 영상과 사진, §3-3 사진을 골랐으면, §4-1 고른 형식으로 저장한다, §4-4 저장한 뒤 알림 / [홈과 보관함](../../specs/frd/home-and-library.md) §2-2 결과물에서 할 수 있는 것 / [공통 규칙](../../specs/frd/common-rules.md) §9 알림 (토스트)
- 결정: [결과물을 사진으로도 보낸다, 보관함 결과물 버튼 정리](../../decisions/2026-12-05-photo-save-and-library-actions.md)
- 시안: [사진으로 저장 시안](https://claude.ai/artifact/VMPgLunjvrX1A19V7qhBc1)
- 개선 기록: [2026-12-05 사진으로 저장](../../changes/2026-12-05-still-image-save.md)
- 구현 상태: 구현 완료, 실기기의 인스타 사진 공유 확인 대기 (2026-12-05)

## 구현 노트

### 완성 장면 사진

- 저장된 mp4의 마지막 장면을 `AVAssetImageGenerator`로 꺼낸다(`RouteRenderer.extractLastFrame`). 다시 그리지 않으니 예전 결과물에도 쓰이고, 영상과 그림이 어긋나지 않는다
- 영상 끝 3초는 정지 장면이라 인코더가 같은 그림을 여러 번 다듬은 뒤다. 마지막 장면의 화질이 영상 중간보다 낫다
- 꺼낸 사진은 `Caches/still-images/`에 jpg로 둔다. 같은 영상이면 다시 꺼내지 않는다. 캐시라 기기 백업에 들어가지 않는다
- 사진에 러닝 데이터가 들어 있어서, 결과물을 지우면 `deleteResult`가 이 사진도 지운다(`stillImagePathFor`가 네이티브와 같은 이름 규칙을 쓴다)

### 인스타 스토리

- 사진을 고르면 `InstagramStoryShare.shareImageToStory`로 `backgroundImage`에 사진만 실어 보낸다

### 화면

- 공용 하단 토스트 `src/components/toast.tsx`는 [공통 규칙](../../specs/frd/common-rules.md) §9 알림 (토스트)를 따른다. 닫힐 때 자기 key를 넘겨서, 그사이 새로 뜬 알림은 지우지 않는다
- 영상·사진 전환 `src/components/export-format-toggle.tsx`를 공유 화면과 보관함 결과물에서 같이 쓴다
- 저장과 공유는 `useSaveToPhotos`, `useInstagramShare`가 고른 형식을 받는다
- 보관함 결과물은 전환과 버튼 묶음을 화면 아래에 붙이고(`bottomGroup`, `marginTop: 'auto'`), 토스트는 그 위로 올린다(`TOAST_ABOVE_ACTIONS`). 화면이 길어도 버튼 자리가 같아서 토스트가 공유 버튼을 가리지 않는다
- 영상을 저장한 뒤 썸네일은 0.8초까지만 기다린다. 넘으면 썸네일 없이 알린다
- 저장 권한 거부 토스트의 "설정"은 측정이 켜진 빌드면 앱 권한 화면, 아니면 iOS 설정을 연다(`openAppPermissions`)

## 검증

- TypeScript 검사 통과, 테스트 62개 묶음 432개 통과, 린트 오류 0개
- 2026-12-05 코드 리뷰 반영: 결과물을 지울 때 완성 장면 사진도 지움, 긴 화면에서도 토스트가 공유 버튼을 가리지 않게 버튼을 아래에 붙임, 닫히던 토스트가 새 토스트를 지우지 않게 함, 카드의 형식 아이콘을 VoiceOver가 읽게 함, 썸네일 대기 상한
- 새 테스트: 사진 저장과 썸네일, 사진을 못 만들었을 때, 영상 저장의 썸네일 실패, 알림 key, 사진 스토리 공유, 꺼낸 사진 캐시와 재시도, 알림 문구, 토스트 3초·5초와 다시 그려질 때 타이머 유지, 보관함의 버튼 정리와 휴지통 확인
- iPhone 17 Pro 시뮬레이터(iOS 26.5) Release 빌드에서 확인. 내용은 [개선 기록](../../changes/2026-12-05-still-image-save.md)의 "확인한 것"
- 남은 것: 실기기에서 사진을 인스타 스토리로 넘기기. 시뮬레이터에는 인스타그램이 없다

## 어긋남 기록

없음
