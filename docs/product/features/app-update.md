# 앱 업데이트 안내

- FRD: [앱 업데이트 안내 FRD](../../specs/frd/app-update.md)
- PRD: [앱 업데이트 안내 PRD](../../specs/prd/app-update.md)
- 결정: [앱이 App Store 버전을 보고 업데이트를 안내한다](../../decisions/2026-12-08-app-update-check.md)
- 시안: [앱 업데이트 안내 시안](https://claude.ai/artifact/JwtG2yuMeeKWM6bs3r8Yem)
- 개선 기록: [2026-12-10 업데이트 안내](../../changes/2026-12-10-app-update.md)
- PR: [#160](https://github.com/everyware-ie/run-mechuri/pull/160)
- 구현 상태: 구현 완료 (2026-12-10). FRD는 2026-12-10 현수 확인으로 `approved`

## 구현 노트

- 계산은 `src/lib/app-update.ts`에 두고 테스트한다. 버전 나누기와 비교, 선택·필수 판단, "나중에" 3일, App Store 조회
- 안내 창은 `src/components/app-update-prompt.tsx`. 루트 레이아웃(`src/app/_layout.tsx`)에 한 번 둬서 어느 화면 위에도 뜬다
- 지금 버전은 측정 모듈이 네이티브 `CFBundleShortVersionString`을 돌려주는 `Tracking.appVersion`을 쓴다. App Store가 비교하는 값과 같다. 모듈이 없으면 `expo-constants`의 앱 설정 버전을 쓴다
- 러닝 중 판단은 측정 모듈의 상태를 직접 읽는다. 진행 중인 기록(`summary`)이 있으면 기다리고 5초마다 다시 본다. 기록이 저장되면 `summary`가 없어진다
  - 판단 결과를 반영하기 전에 러닝 상태를 먼저 읽는다. 그러지 않으면 러닝 중에도 안내 창이 잠깐 비친다(테스트가 잡았다)
- 영상을 만드는 중에는 공유 화면이 안내를 붙잡아 둔다(`src/state/update-prompt-hold.ts`)
- 개발 빌드(`__DEV__`)에서는 확인하지 않는다. 테스트는 `enabled`로 켜서 쓴다
- 첫 확인은 앱을 켜고 1.5초 뒤에 한다. 스플래시 애니메이션 위로 바로 뜨지 않게 하려는 것
- 조회에 실패하면 떠 있던 안내를 그대로 둔다. 필수 안내가 오프라인에서 풀리지 않게 하려는 것
- "지금 업데이트"도 "나중에"처럼 누른 시각을 남긴다(FRD §5 선택 업데이트, 2026-12-10)

## 검증

- TypeScript 검사 통과, 테스트 73개 묶음 522개 통과(새 13개), 바꾼 파일 린트 경고 0개
- 새 테스트: 버전 나누기와 숫자 비교(1.10.0 > 1.9.0), 선택·필수 판단, iOS 미지원, "나중에" 3일과 필수 우선, 조회 주소, 응답 읽기, 실패·오프라인·5초 초과, 안내 창의 선택·필수 동작, 러닝 중 대기, 영상 중 대기, 안내하지 않을 때
- 시뮬레이터 Release 빌드(iPhone 17 Pro, iOS 26.5). 앱 사본의 `CFBundleShortVersionString`만 1.0.0, 0.9.0으로 바꿔 깔고 실제 App Store(1.0.1)와 비교했다
  - 1.0.0: 선택 업데이트, "나중에" 뒤 다시 켜도 안 뜸
  - 0.9.0: "나중에" 기록이 있어도 필수 업데이트, 바깥을 눌러도 안 닫힘, "업데이트"로 나갔다 돌아와도 남음
- 시뮬레이터에서 못 한 것: 러닝 중 대기(새 시뮬레이터에서 러닝을 시작하려면 권한 창을 거쳐야 하고 필수 창이 앞을 막는다), 실기기 App Store 이동, VoiceOver 읽기 순서

## 어긋남 기록

- 2026-12-10 FRD §4 띄우지 않을 때에 "내부 측정 빌드에서는 띄우지 않는다"가 있었지만, App Store 앱도 측정 기능을 포함한 `internal-tracking` 빌드라 전제가 틀렸다. FRD에서 빼고 TestFlight 빌드도 똑같이 판단하는 것으로 고쳤다
