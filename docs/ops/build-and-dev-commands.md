# 빌드·개발 명령어 모음

실기기/시뮬레이터 확인부터 TestFlight 배포까지, 이 프로젝트에서 실제로 쓰는 명령어를 상황별로 정리한다. `frontend/` 안에서 실행하는 게 기본.

합동 그리기를 로컬 서버로 시뮬레이터나 실기기에서 확인하는 방법은 [합동 그리기 로컬 테스트 방법](group-drawing-local-test.md)에 있다.

> **⚠️ 배포 빌드 전에 읽기: 앱 권한과 프로파일 (2026-11-24, 12-27 고침)**
>
> `aps-environment`나 `com.apple.developer.applesignin`처럼 앱에 새 권한을 넣으면 Apple의 App ID `com.mechuri.runmechuri`에도 같은 권한을 켜야 한다. 권한을 켜면 기존 배포용 프로비저닝 프로파일이 무효가 되고, 새로 만들어야 서명된다.
>
> - **`--non-interactive` 빌드는 주 앱의 권한을 켜 주지 않는다(12/27 확인, eas-cli 28.5.0).** 워치와 잠금화면 확장만 맞추고 주 앱은 건너뛴다. 빌드 전에 Apple Developer의 Identifiers에서 직접 켠다
> - 권한을 켠 뒤에는 `--freeze-credentials` 없이 `--non-interactive`로 돌린다. EAS가 저장된 팀 API 키로 프로파일을 새로 만든다. Apple 계정 로그인은 필요 없다
> - **지금 앱 프로파일은 12/27에 만든 `ABLNU65CY9`다.** Apple 로그인과 푸시 알림 권한을 포함한다. 권한이 그대로면 `--freeze-credentials`를 붙여도 된다
> - 서버 주소(`EXPO_PUBLIC_API_URL`)가 없는 빌드에는 Apple 로그인과 푸시 알림 권한이 들어가지 않는다. 계정 입구가 나오지 않는 빌드라서 권한도 뺐다
> - 네이티브 패키지가 늘면 앱 버전도 올린다. 버전을 그대로 두고 OTA를 보내면 이전 바이너리가 꺼질 수 있다
> - 자세한 내용: 아래 2026-12-27 기록, 2026-12-12 두 기록, 2026-11-24, 2026-11-21 기록

## 팀원이 다시 배포할 때

서버는 [Cloud Run 배포와 복구 절차](../../backend/CLOUD-RUN.md)를 따른다. 앱은 아래 순서로 내부 TestFlight에만 올린다.

1. 팀의 Expo 프로젝트와 App Store Connect에 본인 계정으로 접근할 수 있는지 확인한다. 서명 갱신이 필요하면 Apple Developer 권한이 있는 팀원과 진행한다.
2. 깨끗한 main 체크아웃의 `frontend/`에서 실행한다. [EAS 환경 설정](https://expo.dev/accounts/team-mechuri/projects/mechuri/environment-variables)의 production에 `EXPO_PUBLIC_API_URL`과 `EXPO_PUBLIC_KAKAO_NATIVE_APP_KEY`가 있어야 한다. 두 값은 앱에 포함된다. DB 비밀번호, JWT 서명 키, Apple 개인 키는 서버의 Secret Manager에만 둔다.
3. 아래 명령은 한 줄씩 실행한다. 앱 버전과 Apple의 접수 상태를 먼저 확인한다. 서명 권한이 바뀌었다면 프로파일 재생성 안내를 확인하고 진행한다. 빌드가 성공하면 그 빌드의 ID를 제출한다.

```sh
npm ci
npx eas-cli login
npx eas-cli submit:status --platform ios --profile production
EXPO_NO_DOTENV=1 npx eas-cli build --platform ios --profile internal-tracking
npx eas-cli submit --platform ios --profile production --id '<완료된 빌드 ID>'
npx eas-cli submit:status --platform ios --profile production
```

4. 제출한 버전과 빌드 번호가 VALID, IN_BETA_TESTING, 미만료인지 확인하고 이 문서에 소스, 빌드, 제출 결과를 남긴다. 실기기에서는 미백업 기록이 로그인한 계정으로 올라가므로 테스트용 기기와 계정을 쓴다.

## 2026-12-29 정식 제출용 1.2.0(66)

리캡, 러너리즈, 저장 동의가 들어간 정식 제출용 빌드다. 63번 뒤로 [리캡 피드백 반영 PR](https://github.com/everyware-ie/run-mechuri/pull/203)과 [저장 동의 PR](https://github.com/everyware-ie/run-mechuri/pull/205)이 더해졌다.

- 소스: main `b3bf820`. 깨끗한 체크아웃에서 `internal-tracking` 프로필로 빌드했다
- EAS 빌드: [`c0d5ab4e`](https://expo.dev/accounts/team-mechuri/projects/mechuri/builds/c0d5ab4e-cf43-4894-a103-ce180d5de213), `FINISHED`. 약 8분 40초
- EAS 제출: [`9527e3ed`](https://expo.dev/accounts/team-mechuri/projects/mechuri/submissions/9527e3ed-1a7f-40e1-9e99-7ec876b2d5a2). 2026-12-29 22:29 KST에 내부 테스트 `in beta testing`을 확인했다
- App Store Connect 1.2.0에 66번을 연결하고 설명, 새로운 기능, 심사 메모를 넣었다. 출시는 수동이다
- 2026-12-29 22:43 KST에 App Store 심사를 제출했다
- **2026-12-30 09:32 KST에 App Store에 출시했다.** 심사를 통과해 출시 버튼을 직접 눌렀고, App Store Connect 상태가 `배포 준비됨`으로 바뀐 것을 확인했다. 지역은 대한민국 한 곳이다. 10:01에 스토어에서 1.2.0이 보이는 것도 확인했다
- IPA SHA-256: `54da363b9e6b9302f5d25f0171589a5ae6c1fd522ee95d8aeda8855e7e810e98`

**64번과 65번은 올리지 않았다.** 64번에는 저장 동의가 없다. 65번은 동의 화면을 아래 창으로 바꾸기로 하면서 빌드를 취소했다.

**IPA에서 확인한 것.** 버전과 빌드 번호(앱, 워치, 잠금화면 확장), 서명, `aps-environment: production`, Apple 로그인과 HealthKit 권한, 측정 플래그, OTA 채널과 버전 `1.2.0`, `ko.lproj` 하나, 운영 서버 주소, 저장 동의 문구. 로컬 주소와 시연용 코드는 없다.

**2026-12-29에 1.1.0(59)을 App Store에 출시했다.** 12월에 심사를 통과해 출시 대기 중이던 빌드다.

**출시한 날 [공지와 공개 문서](recap-release-2027-01/notice-draft.md)도 고쳤다.** 공지사항, 자주 묻는 질문, 함께 그리기 운영정책이다. 서비스 이용약관도 개정했고 [2027-01-06부터 적용한다](public-docs-log.md).

**남은 것**

- 아이폰에서 저장에 동의한 뒤 리캡을 만들어 건강 앱 달리기가 올라가는지 확인한다 `[확인 필요]`
- 알림은 서버에 애플 알림 키를 넣어야 나간다([알림 켜기](../../backend/CLOUD-RUN.md#알림-켜기)). 앱을 다시 빌드할 필요는 없다

## 2026-12-28 리캡 내부 TestFlight 1.2.0(62·63)과 OTA

[2026 러닝 리캡](../product/features/running-recap.md)을 담은 빌드다. 둘 다 `internal-tracking` 프로필이고 OTA 채널도 `internal-tracking`, 런타임은 `1.2.0`이다.

| 빌드·업데이트 | 소스 | 담긴 것 | 결과 |
|---|---|---|---|
| 빌드 62 | main `0ef3df6` (PR #194, #195) | 리캡 1차 전체 | [`81da3406`](https://expo.dev/accounts/team-mechuri/projects/mechuri/builds/81da3406-9803-4d84-b2ab-35f74831bb7b) `FINISHED`, 내부 테스트 `in beta testing` |
| OTA `cfd9a864` | main `ccbd8aa` (PR #196) | 공유 버튼 두 개(사진 저장, Instagram), 로고 아래 가운데, 'N시' | 62에 배포 |
| OTA `b731ab4c` | main `95a3b30` (PR #197) | 액자 그림 공유, 리캡 글자 Pretendard | 62에 배포 |
| 빌드 63 | main `c566fe2` (PR #199) | 쓸 앱 고르기, 인스타 스토리 스티커, 러너 유형 그림 | [`3a38f138`](https://expo.dev/accounts/team-mechuri/projects/mechuri/builds/3a38f138-c3d0-4bc5-8eba-39bb603076d8) `FINISHED`, App Store Connect 업로드 완료 |

**63은 네이티브가 바뀌어 OTA로 낼 수 없었다.** 건강 기록마다 저장한 앱을 읽고(`getRecapRuns`), 인스타에 스티커로 넘기는(`shareStickerToStory`) 함수를 더했다. 62와 런타임이 같아서 이후 OTA가 62에도 가므로, JS는 두 함수가 없으면 앱 고르기를 건너뛰고 액자 그림 공유로 돌아간다.

**OTA는 측정 플래그를 켜고 보낸다.** `RUNARY_INTERNAL_TRACKING=1` 없이 보내면 62·63에서 `extra.internalTracking`이 꺼진다. `npx expo config`로 켜진 것을 확인하고 보냈다.

```bash
cd frontend
EXPO_NO_DOTENV=1 RUNARY_INTERNAL_TRACKING=1 npx eas-cli update --channel internal-tracking --platform ios --environment production --message "..." --non-interactive
```

**실기기 확인.** 같은 날 지민이 63에서 앱 고르기, 스티커 공유(모서리 투명, 처음 크기), 러너 유형 그림, 카드 넘기기, 카드 5 경로, N1을 확인했다. 출시 심사는 요청하지 않았다.\
1.1.0은 심사를 통과해 개발자 출시 대기 중이다(2026-12-28 기준).

## 2026-12-27 러너리즈 내부 TestFlight 1.1.1(61)

[러너리즈 고도화](../product/features/group-drawing.md)를 처음 담은 빌드다. [리뷰와 QA 수정 PR](https://github.com/everyware-ie/run-mechuri/pull/188)과 [1.1.1 준비 PR](https://github.com/everyware-ie/run-mechuri/pull/187)을 머지한 뒤 만들었다.

개선 기록(전후 화면): [보관함과 만들기, 초대](../changes/2026-12-26-runaries-archive.md), [내 러닝 올리기](../changes/2026-12-26-runaries-upload.md), [모인 화면과 응원](../changes/2026-12-26-runaries-board.md), [저장하고 공유하기](../changes/2026-12-26-runaries-save.md), [알림과 카카오톡 초대](../changes/2026-12-26-runaries-alerts.md), [TestFlight 전 수정](../changes/2026-12-26-runaries-review-fixes.md).

- 소스: main `706a28d`. 깨끗한 체크아웃에서 `npm ci` 후 `internal-tracking` 프로필로 빌드했다.
- EAS 빌드: [`76de46bc`](https://expo.dev/accounts/team-mechuri/projects/mechuri/builds/76de46bc-5db0-4f7d-867b-66e6566d0832), `FINISHED`. 약 8분 26초.
- EAS 제출: [`0b0fb558`](https://expo.dev/accounts/team-mechuri/projects/mechuri/submissions/0b0fb558-683a-4b85-a46b-601c952fc544). 2026-12-27 12:24 KST에 내부 테스트 `in beta testing`을 확인했다
- IPA SHA-256: `95b50878dd0c78509f8bd805f7f11768c4547f5cc6dab93e1ea8a39d94017e0c`.

**60번은 서명에서 실패했다.** 1.1.1부터 앱에 푸시 알림 권한(`aps-environment`)이 들어가는데 App ID에는 Push Notifications가 꺼져 있었다. EAS가 자동으로 켤 것으로 봤지만, `--non-interactive` 빌드에서는 주 앱의 권한을 맞추는 단계를 건너뛴다. 저장된 팀 키로 로그인하는 시점이 그 단계보다 늦기 때문이다. 60번은 Apple에 올라가지 않았다.

**App ID의 Push Notifications를 켰다.** EAS에 저장된 팀 키를 썼다. 먼저 바꾸지 않고 비교해 달라지는 것이 푸시 하나뿐임을 확인했고, Apple 로그인과 HealthKit은 그대로다. 앱 프로파일은 기존 배포 인증서로 `ABLNU65CY9`를 새로 만들었다. 워치와 잠금화면 확장은 바뀌지 않았다.

**IPA에서 확인한 것.** 버전과 빌드 번호, 서명, `aps-environment: production`, Apple 로그인과 HealthKit 권한, 측정 플래그, OTA 버전 `1.1.1`, 운영 서버 주소. 로컬 주소와 시연용 코드는 없다.

**아직 확인하지 못한 것.** 아이폰에서 볼 것은 [러너리즈 아이폰 확인 순서](runaries-iphone-check.md)에 모았다. 알림은 애플 알림 키를 넣어야 나간다([알림 켜기](../../backend/CLOUD-RUN.md#알림-켜기)). 출시 심사는 요청하지 않았다.

## 2026-12-15 로그인 내부 TestFlight 1.1.0(57)

[PR #168](https://github.com/everyware-ie/run-mechuri/pull/168) 머지 후 main `e6c6385`에서 앱 버전을 1.1.0으로 올렸다.
EAS production에 서버 주소와 카카오 네이티브 앱 키를 등록하고 `internal-tracking`으로 [빌드](https://expo.dev/accounts/team-mechuri/projects/mechuri/builds/b6668dff-3d37-46ae-b818-b51573c00776)했다.
[제출](https://expo.dev/accounts/team-mechuri/projects/mechuri/submissions/97e7e3ca-2760-442a-b7b8-58d7b962586f) 후 Apple에서 VALID, IN_BETA_TESTING, 미만료를 확인했다. 출시 심사는 요청하지 않았다.

아래 비공개 배포 이후 앱 접속을 위해 runary-prod의 외부 HTTPS 요청을 허용했다.
앱 토큰이 없는 GET /me와 GET /boards/current는 모두 401을 반환했다.
운영 로그에서 카카오 로그인 200, 기록 업로드 204, 판 생성 201과 조회 200을 확인했다. 두 계정 간 칸 동기화는 실기기 확인이 남았다. 재설치 후 기록 복원과 합동 그리기 사진 영구 저장은 이 빌드에 없다.

## 2026-12-12: 정식 제출용 1.0.2(51)

12/15 1.1.0(로그인) 전에 로그인 없이 먼저 정식 제출하는 빌드다. 다이어리, 러닝 기록 상세, 사진 저장, 다듬은 프리셋, 새 버전 안내가 들어 있다.

- 소스: main `ab1b862`([PR #163](https://github.com/everyware-ie/run-mechuri/pull/163) 머지). 깨끗한 체크아웃에서 `npm ci` 후 `internal-tracking` 프로필로 빌드했다.
- EAS 빌드: `de46798e-ea4c-4234-b28c-404b3169547b`, `FINISHED`. 약 8분 48초.
- EAS 제출: `b6fd9837-6c20-4835-afe6-903b82a67515`. 2026-12-12 Apple 업로드 완료.
- IPA SHA-256: `c46faaedab3d6f00f13800c71c843d2dbbd58fb0aece4d1bf9c0e52200d9db09`.

**번호 49·50은 빌드 없이 소모됐다.** 49는 11/21 이후 현수 Apple 계정으로 돌린 시도다. 이 계정에는 Runary 팀이 보이지 않아 서명 준비에서 멈췄다. 50은 `--freeze-credentials`로 돌린 시도다. EAS가 기존 배포 프로파일(`75BCDDD3BP`)이 무효라며 멈췄다. 업로드 단계까지 가지 않았다.

**프로파일은 EAS의 팀 API 키로 새로 만들었다.** `--freeze-credentials`를 빼고 `--non-interactive`로 돌리자 EAS가 저장된 App Store Connect API 키로 Apple에 접속해, 기존 배포 인증서(`65A755FK39`)로 앱 프로파일을 `5DBYMA4Q88`로 다시 만들었다. Apple 계정 로그인은 필요 없었다. 워치(`P2XA62Z56X`)와 잠금화면(`LUV99367XT`) 프로파일은 유효해서 그대로 썼다. 인증서를 새로 만들거나 폐기하지 않았다. 새 프로파일에는 Apple 로그인 권한이 들어 있어(IPA에 담긴 프로파일로 확인) 1.1.0에서도 쓸 수 있다. 만료는 2027-09-01이다.

```bash
npx eas-cli build --platform ios --profile internal-tracking --non-interactive --no-wait
npx eas-cli submit --platform ios --profile production --id de46798e-ea4c-4234-b28c-404b3169547b --non-interactive
```

**IPA에서 확인한 것.** 버전 `1.0.2(51)`, 언어 폴더는 `ko.lproj` 하나, `RunaryInternalTracking=true`. 권한은 HealthKit과 배포용 `get-task-allow=false`이고 Apple 로그인 권한은 없다. 워치 앱과 잠금화면 확장이 들어 있고 `codesign --verify --deep --strict`를 통과했다.

**심사 제출.** 2026-12-12 13:22 KST, Apple 처리가 끝난 51번을 1.0.2 버전에 붙이고 심사에 제출했다. 상태는 "심사 대기 중"이다. 설명·새로운 기능·심사 메모·스크린샷 9장은 [스토어 등록 자료](../marketing/app-store/listing.md)와 [심사 메모](app-store-review-notes.md)에 적은 그대로다. 출시는 승인 후 자동, 전체 사용자 대상이다. 12/18~25 Apple 연휴 기간에는 심사가 늦어질 수 있다.

## 2026-12-15 서울 Cloud Run 서버 비공개 배포

[PR #166](https://github.com/everyware-ie/run-mechuri/pull/166) 머지 커밋 `c84bdb6`에 합동 그리기 마이그레이션을 추가해 배포했다.
Neon production에 V1과 V2가 적용된 뒤 Hibernate가 좌표 열 이름을 찾지 못했다.
이미 적용한 V2를 유지하고 V3에서 두 열을 `cropx`와 `cropy`로 변경했다. 재배포할 때 V2와 V3를 모두 포함한다.

[Cloud Build](https://console.cloud.google.com/cloud-build/builds;region=asia-northeast3/c5da4849-4ef7-468a-8952-397200103d9b?project=project-ae9f150e-967d-4f38-a09)가 성공했다.
`runary-runtime` 계정으로 Secret Manager의 시크릿 6개를 연결했다. `runary-prod-00005-qm9`가 트래픽 전부를 받는다.
`GET /me`는 외부에서 403, Cloud Run 인증만 통과하고 앱 토큰이 없을 때 401을 반환했다.
실제 소셜 로그인과 사진의 영구 저장은 확인하지 않았다.

## 2026-12-14: 합동 그리기 이미지·영상 TestFlight 1.0.3(55)

사용자 요청으로 [PR #150](https://github.com/everyware-ie/run-mechuri/pull/150)의 커밋 `c9d1562`(머지 전, 프런트·백엔드·문서 CI 통과)를 `internal-tracking` 프로필로 빌드해 제출했다.

- [EAS 빌드](https://expo.dev/accounts/team-mechuri/projects/mechuri/builds/4f9adb5c-d4fa-4d0c-b49f-a09f8c83a879): `FINISHED`, 버전 `1.0.3(55)`.
- [TestFlight 제출](https://expo.dev/accounts/team-mechuri/projects/mechuri/submissions/f925f551-e459-4c0b-b67d-07e10fe7e0fb): 업로드 완료. **Apple 처리와 검증 통과는 아직 확인하지 않았다.** 이전 1.0.2(53)은 업로드 뒤 Apple이 거절했으므로 TestFlight에서 `VALID`인지 확인해야 한다.
- 한계: 합동 그리기는 서버가 로컬 개발 전용이고 이 빌드에 운영 서버 주소가 없어 TestFlight에서는 판을 만들거나 불러올 수 없다. 이미지·영상 합성 화면은 서버 호스팅 뒤에야 실기기에서 쓸 수 있다.
- 남은 확인: 사진 앱 저장, 인스타그램 스토리 열기(이미지·영상). App Store 출시 심사와 외부 테스트 배정은 하지 않았다.

## 2026-12-13: 트레이스 시작점 수정 배포 준비

사용자가 수정 B HTML 시안의 실제 반영과 TestFlight 배포를 승인했다. [개선 기록](../changes/2026-12-13-trace-start-gap.md)처럼 검정 테두리를 투명한 틈으로 바꾸고 점과 선 색을 통일한다. main 머지 후 `internal-tracking` 프로필로 빌드한다. App Store 출시 심사와 외부 테스트 배정은 범위 밖이다.

배포 전 Apple 조회에서 정식 버전은 1.0.2(51), 내부 TestFlight는 1.0.3(54)의 `VALID / IN_BETA_TESTING`이었다. 새 빌드도 1.0.3을 사용하며 빌드 번호는 EAS에서 증가시킨다. 업로드 완료와 Apple 검증 통과는 구분해 기록한다.

## 2026-12-13: 볼트·트레이스 TestFlight 검증 준비

사용자 요청으로 [PR #162](https://github.com/everyware-ie/run-mechuri/pull/162)를 main에 머지한 뒤 내부 테스트 빌드를 시작했다.

- 소스: `2f6bf8fbbe26f68835b15ebde3fda75caa7a5c86`. 서버 주소가 없는 빌드의 Apple 로그인 권한을 제거하는 #163도 포함한다.
- 버전: `1.0.2(53)`. 프로필과 채널은 `internal-tracking`이다. 운영 서버 주소가 없어 계정 로그인은 제공하지 않는다.
- [EAS 빌드](https://expo.dev/accounts/team-mechuri/projects/mechuri/builds/9b598493-ec20-4a53-819d-e9fc24a228e3): `FINISHED`, 13:30 KST 완료.
- [TestFlight 제출](https://expo.dev/accounts/team-mechuri/projects/mechuri/submissions/1c2bba7b-ad78-4b08-8466-c330e680a5c0): 전송은 성공했지만 Apple 검증에서 90062·90186으로 거절됐다. 이미 승인된 1.0.2의 새 빌드 접수가 닫혀 있어 설치할 수 없다. App Store 출시 심사는 요청하지 않았다.
- 머지 전 임시 브랜치 빌드 `1.0.2(52)`는 취소했다. 제출하지 않았다.
- 확인: PR의 프런트·백엔드·문서 CI 통과, 배포 설정 테스트 6개 통과. 별도 작업 폴더에서 빌드해 로컬 환경변수와 개인 GPX 파일은 포함하지 않았다.
- 남은 검증: TestFlight 설치, 볼트의 코너 다음 순서와 3열 2행 배치, 추가 건강 권한과 실제 지표, 트레이스 경로, 저장 이미지·영상 비교. 실제 앱의 전후 화면을 담은 개선 기록도 아직 없다.

### 1.0.3으로 재제출

빌드 번호만 올린 1.0.2(53)은 거절됐다. `frontend/app.json`의 앱 버전을 1.0.3으로 올려 다시 빌드한다. `runtimeVersion`도 `appVersion` 정책에 따라 1.0.3으로 분리된다. 로그인 포함 예정인 1.1.0과는 별개다.

다음 제출 전에는 `eas submit:status`로 승인된 버전을 확인하고, 새 빌드의 `appVersion`과 비교한다. EAS의 제출 `FINISHED`는 바이너리 전송 완료이며 Apple 검증 통과를 뜻하지 않는다. TestFlight에서 해당 빌드가 `VALID`와 `IN_BETA_TESTING`인지 확인한 뒤 설치 가능하다고 안내한다.

근거: 사용자에게 전달된 Apple 오류 90062·90186, [Apple 앱 버전 정의](https://developer.apple.com/documentation/bundleresources/information-property-list/cfbundleshortversionstring).

## 2026-12-12: 로그인 없는 빌드에서 Apple 로그인 권한 빼기

1.0.2를 로그인 없이 먼저 정식 제출하기로 했다. 로그인은 12/15 1.1.0에 넣는다. 그런데 main은 계정 입구가 안 나오는 빌드에도 Apple 로그인 권한(`com.apple.developer.applesignin`)을 넣고 있었다. 기존 배포 프로파일에는 이 권한이 없어서, 47·48번처럼 빌드하면 서명 단계에서 막힌다. 프로파일을 새로 만들려면 Runary 팀의 서명 자산을 다룰 수 있어야 하는데, 현수의 Apple 계정에는 그 권한이 없다.

**고친 것.** 서버 주소가 없는 빌드는 권한을 뺀다. 계정 입구가 나오는 조건(`src/lib/account.ts`의 `accountEnabled`)과 같다.

- `plugins/without-apple-sign-in.cjs`가 권한을 지운다. `expo-apple-authentication`은 설치돼 있으면 플러그인 목록과 상관없이 권한을 넣기 때문에, `app.json`에서 빼는 것만으로는 안 된다
- 이 플러그인은 `app.config.js`에서 목록 **맨 앞**에 둔다. 먼저 등록한 플러그인의 수정이 가장 나중에 실행되므로, 그래야 `expo-apple-authentication`이 넣은 권한을 지운다. 뒤에 두면 지워지지 않는다(테스트로 확인)
- `app.config.test.js`가 `expo prebuild`와 같은 순서로 권한 목록을 계산해 두 경우를 검사한다

**확인한 것.** `npx expo config --type introspect`로 일반·내부 측정 빌드 각각 서버 주소가 없을 때는 HealthKit만, 있을 때는 Apple 로그인 권한까지 들어가는 것을 확인했다. 권한을 뺀 뒤에도 기존 프로파일은 쓰지 못했다. EAS가 무효인 프로파일을 받지 않아서 결국 새로 만들었다(위 1.0.2(51) 기록). 권한을 빼는 처리는 서버 주소가 없는 빌드를 계정 입구와 맞추는 의미로 남겨 둔다.

## 2026-12-03: App Store 제공 언어가 English로 뜨던 문제

App Store 앱 페이지의 "언어"가 English로 떴다. 앱 화면은 모두 한국어다.

**원인.** 이 항목은 App Store Connect에 적은 값이 아니라 올린 빌드로 정해진다. 앱 본체에 들어 있는 `ko.lproj` 같은 언어 폴더를 보고, 하나도 없으면 기본 언어(`CFBundleDevelopmentRegion`)를 쓴다. Expo 57이 만드는 iOS 프로젝트는 언어 폴더가 없고 기본 언어가 `en`이다. React Native의 `ko.lproj`는 별도 묶음(`RCTI18nStrings.bundle`) 안에 들어가서 세지 않는다.

**고친 것.** `app.json`에 두 가지를 넣었다.

| 설정 | 하는 일 |
|---|---|
| `locales.ko` → `locales/ko.json` | prebuild가 `ko.lproj/InfoPlist.strings`를 만들고 앱 리소스에 넣는다 |
| `ios.infoPlist.CFBundleDevelopmentRegion` = `ko` | 기본 언어를 한국어로 바꾼다. English가 목록에서 빠진다 |

- `locales/ko.json`에는 `ios` 아래에 표시 이름만 둔다. 이 파일 값은 `Info.plist`보다 앞서므로, 권한 안내를 넣으면 한국어 기기에서 내부 측정 빌드의 안내(`app.config.js`)를 덮어쓴다. 맨 위에 둔 키는 Android 문자열 파일에도 들어간다
- 앱 이름을 바꾸면 `locales/ko.json`의 표시 이름도 함께 바꾼다. 위 두 가지와 이것을 `frontend/app.config.test.js`가 검사한다
- 영어 기기에서도 앱 안의 시스템 문구(복사·붙여넣기 메뉴, 사진 선택 화면 같은 것)가 한국어로 나온다. 앱 화면이 한국어뿐이라 그대로 둔다

**반영 시점.** 새 빌드가 출시돼야 App Store 표시가 바뀐다. 클라우드 빌드(EAS)는 빌드할 때 prebuild를 하므로 따로 할 일이 없다. 로컬 `ios/`로 빌드할 때는 `npx expo prebuild`를 다시 해서 `ios/Runary/Supporting/ko.lproj`가 생겼는지 확인한다. App Store Connect의 등록 정보 언어(지금 `en-US`만 있음)는 이 설정과 별개라서 App Store Connect에서 따로 바꾼다.

제출 전에 IPA 안의 언어 폴더를 본다. `ko.lproj` 하나만 나와야 한다. 다른 언어 폴더가 있으면 그 언어도 App Store에 뜬다.

```bash
unzip -l /private/tmp/mechuri-production.ipa | grep -o 'Payload/[^/]*\.app/[^/]*\.lproj/' | sort -u
```

**확인한 것.** 클라우드 세션의 복사본에서 `npx expo prebuild --platform ios --no-install`을 돌렸다. 바꾸기 전에는 언어 폴더가 없고 기본 언어가 `$(DEVELOPMENT_LANGUAGE)`(`en`)였다. 바꾼 뒤에는 `ko.lproj/InfoPlist.strings`가 생겨 Xcode 리소스에 등록되고 기본 언어가 `ko`였다. 실제 빌드 IPA와 App Store 페이지는 아직 확인하지 않았다.

## 2026-11-24: 로그인에 쓰는 외부 서비스 설정 현황

로그인·회원가입([PR #143](https://github.com/everyware-ie/run-mechuri/pull/143)), 로그아웃·탈퇴([PR #146](https://github.com/everyware-ie/run-mechuri/pull/146))를 위해 지민이 11/20~11/24에 바꾼 외부 설정이다. 키와 시크릿 값은 이 문서와 저장소에 두지 않는다.

**Apple Developer**

| 항목 | 바꾼 것 | 영향 |
|---|---|---|
| App ID `com.mechuri.runmechuri` | Sign in with Apple capability 켬 | 기존 프로비저닝 프로파일이 무효가 됨. 다음 EAS 배포 빌드는 `--freeze-credentials` 없이 돌려 프로파일을 새로 만든다(아래 11/21 기록) |
| Keys | Sign in with Apple 키 추가. Key ID `2FZJKD22M4` | 탈퇴할 때 서버가 Apple 토큰을 해지하는 데 쓴다. `.p8` 파일은 처음 한 번만 내려받을 수 있다 |
| Devices | 지민 iPhone 17(`00008150-0012630E3EEB401C`) 등록 | Xcode 자동 서명이 등록했다 |
| Profiles | 앱·워치·잠금화면 개발 프로파일 | Xcode 자동 서명이 다시 만들었다 |

**`.p8` 키 보관**

- 저장소에 커밋하지 않는다. 루트 `.gitignore`에 `*.p8`, `backend/.gitignore`에 `config/`가 있다
- 로컬 서버: `backend/config/AuthKey_2FZJKD22M4.p8`, 설정은 `backend/config/application.properties`의 `app.apple.key-id`, `app.apple.private-key-path`
- 팀 공유: 노션에 있다. 노션 페이지는 팀원만 볼 수 있게 둔다
- 서버를 배포할 때는 배포 서버의 비밀 저장소로 옮긴다

**카카오 디벨로퍼스**

| 항목 | 값 |
|---|---|
| 앱 ID | `1658837`. 서버가 카카오 토큰이 우리 앱에서 발급된 것인지 확인할 때 쓴다(`backend` 설정에 있음) |
| 플랫폼 | iOS, 번들 ID `com.mechuri.runmechuri` |
| 카카오 로그인 | 켬. 동의항목은 하나도 설정하지 않음 |
| 네이티브 앱 키 | 저장소에 두지 않는다. 로컬은 `frontend/.env.local`, EAS는 아래 환경변수 |

**EAS**

| 항목 | 값 |
|---|---|
| 환경변수 `EXPO_PUBLIC_KAKAO_NATIVE_APP_KEY` | `development` 환경에만 등록(sensitive). **TestFlight·스토어 빌드에 카카오 로그인을 넣으려면 `preview`·`production` 환경에도 등록해야 한다** |
| 등록 기기 | 지민 iPhone 17만. 팀원 기기는 `npx eas-cli@latest device:create` → Developer Portal에서 추가한 뒤 개발 빌드를 다시 돌린다 |
| 개발 빌드 | `1.0.1(48)`, `348efa03-bb05-42e2-bfee-97b0f077a338` |

## 2026-11-21: Xcode 27 로컬 빌드 실행 실패와 EAS 개발 빌드 48

로그인 실기기 확인([PR #143](https://github.com/everyware-ie/run-mechuri/pull/143)) 중 지민의 Mac(Xcode 27.2, 2026-11-01 설치)에서 `npx expo prebuild` 후 Xcode로 설치한 개발 앱이 로고에서 멈췄다. Xcode 콘솔의 원인은 다음과 같다.

```
Application failed to launch: UIScene life cycle is required for apps built with this SDK.
```

iOS 27 SDK로 빌드한 앱은 UIKit scene 생명주기를 써야 실행된다. Expo SDK 57 템플릿은 예전 AppDelegate 방식이라 iOS가 시작 단계에서 막는다. 컴파일은 성공하므로 빌드만으로는 드러나지 않는다.

- Expo는 `57.0.23`부터 `expo-build-properties`의 `ios.enableSceneSupport`로 scene 생명주기를 켤 수 있다. 설치된 `expo-build-properties@57.0.23`의 `iosSceneSupport.js`에서 확인했다. 우리는 `expo 57.0.17`이라 쓰려면 Expo 패치 업그레이드가 먼저 필요하다([Expo PR #50191](https://github.com/expo/expo/pull/50191), [이슈 #46664](https://github.com/expo/expo/issues/46664))
- App Store는 2027년 4월부터 iOS 27 SDK 빌드를 요구한다고 알려져 있다([정리 글](https://useffect.sh/en/xcode-27-app-store-requirement)). 업그레이드는 별도 작업으로 남긴다. 측정·워치·잠금화면·공유 회귀 확인이 함께 필요하다
- 그때까지 Xcode 27 Mac에서는 EAS 개발 빌드를 쓴다

**EAS 개발 빌드 절차.** 로그인과 빌드는 질문에 답해야 하므로 macOS 터미널 앱에서 직접 실행한다.

```bash
cd ~/Desktop/mechuri/run-mechuri/frontend   # 아래 명령은 모두 frontend/에서 실행
npx eas-cli@latest login
# 카카오 키는 app.config.js가 빌드 서버에서 읽는다. development 환경에 한 번 등록한다
npx eas-cli@latest env:create --name EXPO_PUBLIC_KAKAO_NATIVE_APP_KEY --value "$(grep '^EXPO_PUBLIC_KAKAO_NATIVE_APP_KEY=' .env.local | cut -d= -f2-)" --environment development --visibility sensitive --non-interactive
npx eas-cli@latest build --profile development --platform ios
```

- 기기 등록은 "Developer Portal"에서 가져온다. 이번에는 지민 iPhone 17만 넣었다. 팀원 기기는 `npx eas-cli@latest device:create`로 추가한 뒤 다시 빌드해야 설치된다
- 서버 주소(`EXPO_PUBLIC_API_URL`)는 EAS에 넣지 않는다. 개발 앱은 화면 코드를 로컬 Metro에서 받고, Metro가 `.env.local`을 읽는다
- 결과: `1.0.1(48)`, EAS 빌드 `348efa03-bb05-42e2-bfee-97b0f077a338`, `FINISHED`(약 8분). 설치 링크로 iPhone 17에 설치했고 TestFlight 제출은 하지 않았다
- 지민 Mac에는 CocoaPods가 없어서 `brew install cocoapods`(1.17.0)로 설치했다

**OTA 업데이트 주의 (2026-11-22).** 로그인 작업이 네이티브 패키지(`expo-apple-authentication`, `@react-native-kakao/*`, `expo-secure-store`)를 추가했다. `runtimeVersion` 정책이 `appVersion`이라, 앱 버전을 그대로 둔 채 `eas update`를 보내면 이 패키지가 없는 이전 바이너리(예: 1.0.2(48))가 새 JS를 받는다. 로그인 화면이나 저장 기능을 쓰는 순간 꺼질 수 있다. **로그인이 들어간 코드를 배포하기 전에 앱 버전을 올리고, OTA는 새 바이너리에만 보낸다.**

## 2026-11-21: Sign in with Apple capability 추가와 프로파일 재생성

로그인 구현([PR #143](https://github.com/everyware-ie/run-mechuri/pull/143))을 위해 Apple Developer에서 App ID `com.mechuri.runmechuri`에 Sign in with Apple을 켰다. `app.json`의 `ios.usesAppleSignIn: true`가 이 capability를 요구한다.

capability를 바꾸면 이 App ID를 포함한 기존 프로비저닝 프로파일이 모두 무효가 된다. Apple이 저장할 때 같은 내용을 경고한다. 이미 배포된 TestFlight·App Store 빌드와 설치된 앱에는 영향이 없다.

- **Xcode로 실기기 설치**: 자동 서명이 개발용 프로파일을 새로 받아 온다. 따로 할 일은 없다
- **다음 EAS 빌드**: 배포용 프로파일을 새로 만들어야 한다. EAS가 빌드 중에 재생성할지 묻는다
  - **`--freeze-credentials`를 붙이면 재생성하지 않아 서명 단계에서 실패한다.** capability를 바꾼 뒤 첫 빌드는 이 옵션 없이 돌린다
- 워치(`.watch`)·잠금화면(`.liveactivity`) 확장은 App ID가 따로라 바뀌지 않는다

로그인이 들어간 개발 앱은 서버 주소(`EXPO_PUBLIC_API_URL`)와 카카오 키(`EXPO_PUBLIC_KAKAO_NATIVE_APP_KEY`)가 `frontend/.env.local`에 있어야 한다. EAS 빌드에서 쓰려면 EAS 환경변수에도 등록해야 한다. 로컬 서버 실행 방법은 [로그인 구현 노트](../product/features/account-login.md)의 "로컬 테스트 방법"에 있다.

## 2026-11-21: 다이어리 TestFlight 1.0.2(48)

[11/20 회의](../meetings/2026-11-20/synthesis.md)에서 #143(로그인 구현)을 뺀 PR을 머지하기로 했다. #136 다이어리, #140 크루 기획서·시안, #141 QA 기록이 main에 들어간 뒤 앱 버전을 1.0.2로 올렸다([#144](https://github.com/everyware-ie/run-mechuri/pull/144)). 1.0.1이 App Store에 출시돼 같은 버전으로는 새 빌드를 올릴 수 없다.

- 새 버전: `1.0.2(48)`. 프로필과 채널은 `internal-tracking`이며 측정 플래그를 포함한다.
- 소스: `75fa92b39053a6d22750100f161e9eab6682d333`.
- EAS 빌드: `5bb962b5-0986-4f7d-846c-6e8dbc72acac`, `FINISHED`. 생성부터 완료까지 약 7분 45초다. `--freeze-credentials`로 기존 서명을 그대로 썼다.
- EAS 제출: `77f9bbf4-5c28-4399-b5a5-ec537d4cb9ca`. 테스트 안내문 옵션 없이 제출했다.
- 1.0.1(47) 뒤 바뀐 앱 코드는 다이어리 탭과 러닝 탭 아이콘(달리는 메추리)뿐이다.

main에서 `tsc --noEmit`, `eslint src/ modules/`(오류 0, 기존 경고 30), Jest 55개 묶음 402개, `check-docs.py`가 통과했다. GitHub CI도 `75fa92b`에서 통과했다.\
새 작업 폴더에서 처음 돌린 Jest는 3개 묶음이 실패했고 다시 돌리니 모두 통과했다. 원인은 확인하지 않았다.\
새 작업 폴더에는 git이 무시하는 `frontend/expo-env.d.ts`가 없어 타입 검사가 CSS 모듈을 찾지 못했다. 파일을 만든 뒤 다시 돌려 통과했다.

Connect 화면에서 확인한 제출 상태(11/21 12:10경)다.

- 내부 `Team (Expo)`: `1.0.2(48)` 테스트 중. 업로드 뒤 약 10분 만에 처리됐다.
- 외부 `외부 베타`: 그룹에 추가하고 베타 심사에 제출했다. 심사 대기 중이다. 새 버전이라 1.0.0(23) 때와 달리 베타 심사를 거친다.
- 외부 테스트 내용은 한국어로 다이어리 탭과 메추리 아이콘을 확인해 달라고 적었다.
- 실제 TestFlight 설치 확인은 아직 하지 않았다.

## 2026-11-03: 보관함과 러닝 탭 TestFlight 1.0.1(47)

사용자가 하단 탭과 경로 아이콘을 선택하고 [FRD](../specs/frd/home-running-tabs.md) 2~4절의 구현을 승인했다. 같은 측정 UI 브랜치에서 두 화면을 탭으로 연결하고 편집의 경로 아이콘을 공유했다. 첫 실행 안내의 낡은 측정 제외 문구와 안내 반복 경로도 리뷰에서 수정했다.

전체 Jest 53개 묶음 391개, 타입·린트·구성·문서 검사와 iOS Hermes 번들 생성이 통과했다. 린트는 오류 0개와 기존 경고 30개다. 실기기 탭 전환과 측정 중 복귀를 확인했으며 자세한 범위는 [구현 노트](../product/features/home-running-tabs.md)에 남긴다.

기존 서명 자산을 고정하는 `--freeze-credentials`로 1.0.0(46)을 요청해 계약과 서명 준비를 통과했다. 이어 성공한 Apple 조회에서는 기존 39번이 `READY_FOR_DISTRIBUTION`으로 바뀌었다. 새 정식 제출에 사용할 수 있도록 46번 빌드를 취소하고 앱 버전을 1.0.1로 올렸다. 기존 버전의 빌드 선택은 유지했고 공개 문서의 본문과 수정 시각도 전후 동일하다.

- 새 버전: `1.0.1(47)`. 프로필과 채널은 `internal-tracking`이며 측정 플래그를 포함한다.
- 소스: `1b55232d2a7bf53a8db3f7cffc0f0c6d41a63053`.
- EAS 빌드: `a9a9548b-0cce-4abe-bc80-8df2b2af0dc3`, `FINISHED`. 생성부터 완료까지 약 8분 9초다.
- IPA: `/private/tmp/runary-tabs-1.0.1-47.ipa`. SHA-256은 `c63fbfb4ffbc2c908d37fe9475371366caefde6d878e214d543d17f21ac41aa2`다.

최종 IPA에서 아이폰·워치·잠금화면 확장 세 타깃의 버전과 번호가 모두 일치했다. 측정 플래그, 배경 위치, 워치 운동 처리, 실시간 현황, 위치·동작·건강 권한 설명과 개인정보 매니페스트 13개를 확인했다. 시스템 신뢰 저장소를 이용한 깊은 서명 검증도 통과했다.

테스트 안내문 자동 등록은 EAS 요금제 제한으로 접수 전에 실패해 해당 옵션만 제외했다. 같은 빌드 ID로 다시 요청한 제출 ID는 `fe9913d3-7975-414c-aaf5-40c37829b5e6`이며 최종 상태는 `FINISHED`다. 새 테스터 그룹을 만들지 않았다.

제출 대기열 뒤 Apple 업로드를 완료했다. 전체 상태 조회에서 Apple 500 오류가 반복돼 Connect 화면과 빌드만 읽는 API로 확인했다. Apple 빌드 ID `2db16544-ab7b-457a-a44c-c01e4aff5b4b`는 **`1.0.1(47) / VALID / IN_BETA_TESTING / expired:false`**다. 기존 내부 그룹 `Team (Expo)`의 테스터 3명에게 연결된 것도 화면에서 확인했다. 외부 상태는 `READY_FOR_BETA_SUBMISSION`이며 외부 그룹이나 정식 제출 빌드는 바꾸지 않았다.

최종 조회는 `/private/tmp/runary-tabs-build-apple-status.json`, 구성 검사는 `/private/tmp/runary-tabs-47-ipa-check.json`, 제출 로그는 `/private/tmp/runary-tabs-submit47-retry.log`에 있다. 실제 TestFlight 재설치 검증은 이번 배포에서 수행하지 않았으며 개발 앱의 실기기 QA와 구분한다.

## 2026-11-02~03: 측정 UI 최종 검토와 TestFlight 중단

측정 브랜치의 `41c627a`에서 안내 문구와 줄바꿈을 다듬고, 스토어 빌드의 팀 테스트 배지·진단을 숨겼다. 기존 전체 Jest 381개와 새 표시 조건을 포함한 관련 14개, 타입·린트·구성 검사를 통과했다. 기존 Swift 225개와 개발 앱 47·48의 실기기 QA 근거는 유지한다.

별도 깨끗한 체크아웃에서 `internal-tracking` 스토어 빌드를 요청했다. EAS 번호는 44에서 45로 증가했지만 Apple 개발자 계약 동의 요구로 서명 준비가 실패했다. 계정 소유자 Jimin Kim이 최신 Program License Agreement에 직접 동의해야 한다. **새 EAS 빌드 ID·IPA·TestFlight 등록은 없다.**

대화형 자격 증명 관리 명령도 자동 승인 검토에서 거절돼 실행하지 않았다. 새 서명 자산, 기기 등록과 계약 동의는 진행하지 않았다. 기존 정식 심사 `1.0.0(39) / WAITING_FOR_REVIEW`는 전후 조회에서 같고 공개 문서도 변경하지 않았다.

[배포 재개와 다음 정식 심사 준비](measurement-release-2026-11-02.md)에 고정 소스, 검사 결과, 실패 로그와 비공개 Notion 초안을 모았다. 계약 동의 뒤 새로 생성되는 빌드 ID로 업로드하고 Apple 내부 설치 가능 상태를 확인한 뒤 번호를 안내한다.

## 2026-11-02: 워치 예외 상황 수정 로컬 개발 빌드 48

같은 측정 UI 브랜치에서 종료 요청의 ID·시각 보존과 대기 상태 표시를 수정했다. 실제 워치 제어 본문을 사용하는 `sh scripts/check-watch-exceptions.sh`의 33개 예외 검사를 추가했다. Apple API는 테스트 대역이며 SwiftUI 화면이나 실제 HealthKit 충돌을 대신 검증하지 않는다.

기존 서명과 DerivedData로 세 타깃을 48번으로 빌드하고 깊은 서명을 검증했다. 생성 프로젝트의 세 `Info.plist`는 빌드 후 복원했으며 새 서명 자산이나 기기 등록은 없다. 아이폰에 업데이트 설치한 뒤 워치의 실제 `build:48,sync:4,launchHandled:true` 응답과 심박 수신을 확인했다.

빌드 로그는 `/private/tmp/runary-watch-exceptions-build48.log`, 예외 검사 로그는 `/private/tmp/runary-watch-exceptions-final.log`다. 기존 기록의 설치 전 사본은 `/private/tmp/runary-watch-exception-before48`에 있다. [QA 범위](../product/features/tracking-screen-refinement.md#예외-상황-qa와-종료-요청-보존)를 참고한다. 새 TestFlight 제출이나 main 머지는 하지 않았다.

워치에서 응답 지연 중 종료를 요청하고 아이폰 복구 후 같은 러닝의 종료 시각·단일 저장을 확인했다. 최종 사본 `/private/tmp/runary-watch48-exceptions-final`의 53건은 모두 완료됐으며 기존 51건의 기록 파일은 보존됐다. 두 QA를 모두 종료하고 워치 연동과 건강 자동 저장은 기존 꺼짐으로 복원했다.

## 2026-11-02: 워치 시작 보완 로컬 개발 빌드 47

`codex/feature/tracking-screen-refinement`에서 명시적 운동 실행 요청 뒤의 백그라운드 세션 시작 조건을 보완했다. 기존 서명과 DerivedData를 재사용하고 아이폰·워치·잠금화면 타깃을 로컬 47번으로 빌드했다. 전체 Debug 빌드, 세 타깃 버전과 깊은 서명 검증 후 아이폰에 업데이트 설치했다. 생성 프로젝트의 `Info.plist`는 빌드 뒤 원본으로 복원했다. 새 인증서·프로파일·기기 등록은 없다.

실제 워치 응답 `build:47,sync:4,launchHandled:true`와 심박 수신, 사용자의 앱 목록 이후 측정 화면 자동 복귀 확인을 받았다. 아이폰 앱 응답을 40초 멈췄다가 자동 복구한 뒤 같은 러닝의 새 심박도 수신했다. Mac의 워치 직접 개발 연결은 여전히 복구되지 않았으며 동봉 앱 업데이트로 확인했다.

빌드 로그는 `/private/tmp/runary-watch-handoff-build47.log`, Swift 검사 로그는 `/private/tmp/runary-watch-handoff-swift.log`다. [구현 노트](../product/features/tracking-screen-refinement.md#로컬-47번의-시작과-자동-복귀-재검증)에 실기기 범위와 남은 항목을 기록했다. 47번은 로컬 개발 앱 번호이며 새 TestFlight 제출이나 main 머지는 없다.

종료 후 재시작도 `requested:reachable` 요청 성공과 새 심박 수신을 확인했다. 최종 기기 사본 `/private/tmp/runary-watch47-final-20261102`의 51건은 모두 완료 상태이며 QA 전 47건의 파일은 변경되지 않았다.

## 2026-10-25: 앱 재개와 현황 복구 실기기 QA

[PR #125](https://github.com/everyware-ie/run-mechuri/pull/125)의 `ce89946`에서 내부 개발 앱을 빌드했다. 기존 `/private/tmp/runary-live-build` DerivedData와 개발 인증서·프로파일을 재사용했으며 아이폰·워치·잠금화면 확장의 iphoneos Debug 빌드와 깊은 서명 검증을 통과했다. 새 인증서나 기기 등록은 없다.

iPhone 11 Pro의 TestFlight `1.0.0(42)` 위에 개발 앱 `1.0.0(1)`을 설치했다. 실제 설치 버전, 내부 측정 플래그, LAN 개발 서버 연결을 확인했다. 보관함 26개와 기존 편집 초안은 유지됐다. 워치 직접 설치·응답은 이번 확인 범위에 넣지 않았다.

앱 즉시 재개와 삭제한 잠금화면 현황 복구를 실기기에서 확인했다. QA 러닝은 21.15초·0km로 종료·저장했다. 상세 근거와 남은 확인은 [구현 노트](../product/features/run-resume-and-record-compatibility.md#1025-실기기-확인)에 있다.

사용자가 여러 작업을 묶어 배포하기로 했으므로 TestFlight에는 제출하지 않았다. 아이폰은 로컬 QA용 개발 앱 상태이며, TestFlight 배포 번호는 올리지 않았다.

## 2026-10-22: 기본 배경 6장과 편집 개선 내부 배포

사용자 요청으로 [PR #119](https://github.com/everyware-ie/run-mechuri/pull/119)(기본 배경 6장)와 [#121](https://github.com/everyware-ie/run-mechuri/pull/121)(러닝 데이터 라벨 가독성), [#122](https://github.com/everyware-ie/run-mechuri/pull/122)(도구 버튼 접기), [#123](https://github.com/everyware-ie/run-mechuri/pull/123)(코너 프리셋 재배치)을 머지한 main을 내부 테스터용으로 배포했다. 배포 소스는 `4e0713bd559066237cc163f8abd08a7e2968d8f9`다. 머지 후 main CI는 통과했다. 개인 설정을 제외한 별도 깨끗한 체크아웃에서 기존 잠금 파일대로 `npm ci`를 한 뒤 `internal-tracking` 프로필로 클라우드 빌드를 요청했다.

- 버전: `1.0.0(42)`.
- EAS 빌드: `0bd2ff5b-8bd5-4e0c-9ed0-f56514654cd4`.
- 빌드 프로필과 채널: `internal-tracking`, `RUNARY_INTERNAL_TRACKING=1`.
- 빌드 결과: `FINISHED`. 클라우드 빌드 시간은 약 7분 40초다. 빌드가 가리키는 커밋이 배포 소스와 같은 것을 확인했다.
- 제출 ID: `c53c74d6-9bc9-415e-8a1c-b58dedd626b0`. EAS 제출은 Apple App Store Connect 업로드까지 완료했다.

**확인한 것.** 머지한 네 PR의 CI(타입·린트·테스트·문서 검사)와 main CI 통과, 전체 Jest 366개 통과, 사용자가 개발 앱을 Xcode에서 실행해 Swift 컴파일과 저장 영상의 라벨·코너 배치를 확인했다.

**확인하지 않은 것.** 아래는 이번 배포에서 하지 않았다.

- Apple의 처리 결과(`VALID / IN_BETA_TESTING`, 만료 여부). 업로드 직후라 아직 조회하지 않았다. 내부 테스터가 설치할 수 있는지는 이 조회 뒤에 확정한다
- 제출한 IPA의 버전과 내부 기능 설정 확인
- 이 TestFlight 빌드를 실기기에 설치해 다시 확인하는 것
- 측정 기능. 이번 변경에서 측정 코드는 건드리지 않았고 새로 검증하지도 않았다. 10/20 회의에서 나온 측정 QA 4건은 이 빌드에 해결돼 들어가지 않았다([QA 기록](qa-log.md))

**후속 확인 (2026-10-27).** `eas submit:status` 조회에서 42번의 `VALID / IN_BETA_TESTING`, 미만료를 확인했다. 내부 테스터는 설치할 수 있다.

내부 테스터용 배포다. 외부 공개 그룹과 정식 심사 제출은 이번 작업에서 변경하지 않았다. 인증서 생성·폐기와 기기 등록도 하지 않았다.

팀 공유 문안:

> Runary TestFlight 1.0.0(42) 올렸어요. Apple 처리가 끝나면(5~10분) 내부 테스터는 설치할 수 있어요. 기본 배경이 러닝 풍경 6장으로 바뀌었고, 편집 화면에서 오른쪽 도구 버튼을 접었다 펼 수 있어요. 러닝 데이터의 라벨(TIME·PACE)이 더 잘 보이고, 코너 프리셋은 날짜가 통계 위에 붙어요. 항목을 끄고 켜면서 코너 배치가 자연스러운지 봐 주세요.

## 2026-10-19: 잠금화면 제어와 자체 기록 편집 내부 배포

사용자 요청으로 [PR #114](https://github.com/everyware-ie/run-mechuri/pull/114)를 CI 통과 뒤 main에 머지했다. 배포 소스는 `cbd2007695851e2ce5904b56e42383516418dc92`다. 머지 후 main CI도 통과했다. 개인 설정을 제외한 별도 체크아웃에 잠금 파일대로 의존성을 설치하고 `internal-tracking` 프로필로 클라우드 빌드를 요청했다.

잠금화면에서 일시정지·즉시 재개·종료 저장, GPS 준비를 따로 누르지 않는 시작, 시작 전 위치 표시를 포함한다. 완료한 Runary 기록으로 경로 그림을 만들고 결과물 상세에서 영상 재생과 탐색을 할 수 있다. 사용자가 확인한 실제 5.41km 러닝과 워치 연동은 기존 검증 근거로 유지한다. Jest 359개, 측정·저장 Swift 133개, 잠금화면 30개, 구간 Swift 6개와 영상 보관·미리보기·설정·타입·린트·문서 검사를 통과했다. 린트는 오류 0개와 기존 경고 30개다.

새 잠금화면 확장의 App Store 프로파일이 없어 첫 요청은 빌드 시작 전에 멈췄다. 번호 40은 예약됐지만 실제 빌드나 Apple 업로드는 없다. 기존 배포 인증서를 재사용해 `RunaryLiveActivity`의 프로파일 `LUV99367XT`를 생성하고 EAS에 연결했다. EAS SDK의 관리 API 인증을 사용했으며 개인키를 파일로 내보내지 않았다. 인증서 생성·폐기와 기기 등록은 하지 않았다.

- 버전: `1.0.0(41)`.
- EAS 빌드: `21395909-1d31-4a90-8c1b-23144ad4fe12`.
- 빌드 프로필과 채널: `internal-tracking`, `RUNARY_INTERNAL_TRACKING=1`.
- 빌드 결과: `FINISHED`. 클라우드 빌드 시간은 약 7분 49초다.
- 제출 ID: `a03ec906-7a18-4656-88b3-885533c123ec`, EAS 제출 결과 `FINISHED`.
- Apple 상태: `VALID / IN_BETA_TESTING`, 미만료. App Store Connect 조회로 내부 테스터의 설치 가능 상태를 확인했다.

제출한 IPA를 내려받아 아이폰·워치·잠금화면 확장의 버전이 모두 `1.0.0(41)`인 것을 확인했다. 아이폰의 `RunaryInternalTracking`과 `NSSupportsLiveActivities`, 위치 백그라운드 모드 및 워치 동봉도 확인했다. 새 TestFlight 바이너리를 실기기에 설치해 다시 러닝한 것은 아니며 앞서 확인한 개발 앱의 사용자 QA와 구분한다.

빌드 서버의 Expo Doctor는 21개 중 19개 검사를 통과했다. 권장 패치와 다른 패키지 22개, 정적·동적 앱 설정의 차이를 보고했다. `app.config.js`가 실제로 `app.json`을 복사한 뒤 내부 빌드 설정을 추가하는 코드를 확인했고 일반·내부 설정 회귀 검사도 통과했다. 검증한 잠금 파일을 유지해 빌드를 진행하며, 패치 업데이트는 별도 회귀 검증 대상으로 남긴다.

내부 테스터용 배포다. 외부 공개 그룹과 정식 심사 제출은 이번 작업에서 변경하지 않는다.

팀 공유 문안:

> Runary TestFlight 1.0.0(41) 업데이트했습니다. 내부 테스터는 지금 설치할 수 있어요. 잠금화면에서 러닝 일시정지·재개·종료, Runary 측정 기록으로 영상 만들기, 결과물 상세의 재생 버튼과 탐색바를 확인해 주세요.

## 1. 개발 중 — JS/TS만 고쳤을 때

**JS/TS 코드(화면, 컴포넌트, 로직)만 바꿨다면 이것만 있으면 된다.** 네이티브 재빌드 필요 없음.

```bash
npx expo start
```

- 이미 기기에 설치된 앱(개발 빌드)이 켜져 있으면 자동으로 새 코드를 받는다.
- 화면이 이상하게 안 바뀌면 캐시 문제일 수 있다 — `npx expo start -c` (캐시 클리어).
- 앱이 아예 안 켜져 있으면, 기기에서 앱을 직접 실행해 Metro(`expo start`)에 연결한다.

### 흔들어도 개발 메뉴가 나오지 않을 때

**TestFlight 앱에서는 개발 메뉴가 열리지 않는다.** 흔들기는 이미 설치된 개발용 앱에서 메뉴를 여는 동작이지, TestFlight를 개발용으로 바꾸는 동작이 아니다. [Expo 개발용 빌드 안내](https://docs.expo.dev/develop/development-builds/use-development-builds/).

이 프로젝트는 개발용과 TestFlight의 bundle ID가 모두 `com.mechuri.runmechuri`다. 같은 아이폰에서는 나중에 설치한 버전으로 교체된다. TestFlight 업데이트 후 로컬 QA로 돌아오려면 개발용 앱을 다시 빌드·설치하고 개발 서버를 실행한다. 앱을 먼저 삭제할 필요는 없다.

```bash
npx expo start --dev-client --lan --port 8081
```

개발용 앱의 서버 선택 화면에서 연결하거나 Metro에 나온 QR 코드로 연다. LAN 연결은 Mac과 아이폰이 같은 네트워크에 있어야 한다. 개발용 앱이 연결된 뒤에는 Metro 터미널의 `m`으로도 개발 메뉴를 열 수 있다. [Expo 디버깅 도구 안내](https://docs.expo.dev/debugging/tools/).

**설치 완료가 떴는데도 서버에 붙지 않으면 폰에 깔린 앱부터 본다.** 2026-10-03에 `expo run:ios`가 설치 완료를 출력했는데, 폰에는 TestFlight 빌드 25가 그대로 있었다. 개발용 앱이 아니니 서버 목록도 흔들기 메뉴도 나오지 않았다. 빌드 번호로 구분한다. 개발용은 `1`, TestFlight는 배포 번호(예: `25`)다.

```bash
xcrun devicectl device info apps --device <UDID> --bundle-id com.mechuri.runmechuri
```

TestFlight 번호가 보이면 이미 만든 개발용 앱을 직접 설치하고, 개발 서버 주소로 바로 연다. `<맥 IP>`는 `ipconfig getifaddr en0`으로 확인한다.

```bash
xcrun devicectl device install app --device <UDID> ~/Library/Developer/Xcode/DerivedData/<프로젝트>/Build/Products/Debug-iphoneos/app.app
xcrun devicectl device process launch --device <UDID> --terminate-existing --payload-url "exp+mechuri://expo-development-client/?url=http%3A%2F%2F<맥 IP>%3A8081" com.mechuri.runmechuri
```

`CI=1`을 붙여 띄운 개발 서버는 코드를 고쳐도 다시 불러오지 않는다. 바로 반영되게 하려면 위의 `npx expo start --dev-client --lan`으로 띄운다.

## 2. 네이티브 쪽을 바꿨을 때 (새 패키지·설정·bridge 모듈)

**Swift 파일 "내용"만 바꾼 거면 이 단계 없이 바로 3번(Xcode Run)으로 가도 된다** — 이미 링크된 로컬 모듈은 Xcode가 원본 경로를 그대로 참조해서, 다시 빌드만 해도 반영된다.

**새 npm 패키지를 설치했거나, `app.json`/plugin 설정을 바꿨거나, 새 네이티브 모듈을 추가했을 때만** 아래가 필요하다.

```bash
npm install                 # package.json 바뀐 거 반영
npx expo prebuild            # ios/ 프로젝트 재생성 (+ pod install 겸함)
```

- `prebuild`는 `ios/`, `android/` 폴더를 설정 기준으로 다시 만든다. 기존 `ios/`가 있으면 덮어쓸지 물어본다.
- **`ios/`에서 `pod install`만 다시 돌릴 때 `Unicode Normalization not appropriate for ASCII-8BIT` 오류가 나면** 터미널 문자 인코딩 문제다. `LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8 pod install`로 돌린다 (2026-10-03, 영상 배경 작업 중 확인).
- 한국어 언어 폴더(`ios/Runary/Supporting/ko.lproj`)도 prebuild가 `app.json`의 `locales`로 만든다. 이 폴더가 빠진 채 배포하면 App Store 제공 언어가 English로 뜬다(위 2026-12-03 기록).
- 현재 표시 이름은 `Runary`다. 새로 prebuild한 iOS 프로젝트는 `Runary.xcworkspace`를 사용한다. 이름 변경 전에 생성한 로컬 프로젝트에는 `app.xcworkspace`가 남아 있을 수 있으므로 실제 파일명과 scheme을 확인한다.

## 3. 실기기/시뮬레이터에서 직접 확인 (Xcode)

```bash
open ios/*.xcworkspace        # Xcode 실행 (반드시 .xcworkspace, .xcodeproj 아님)
```

Xcode가 열리면:

1. 상단 기기 선택 드롭다운에서 **연결된 실기기** 또는 **시뮬레이터** 선택
2. **Run(▶)** — 빌드 + 설치까지 한 번에

**실기기로 Run 하려면**: Xcode → Settings → Accounts에 Apple Developer 계정이 로그인돼 있어야 한다. 로그인 안 돼 있으면 "No Account for Team ..." 에러가 남 — 이건 GUI에서 직접 로그인해야 풀리는 문제.

**계정 로그인이 안 될 때**: 시뮬레이터로는 서명 없이 Run 가능 — 코드가 맞게 컴파일되는지 정도는 확인할 수 있다(단, HealthKit 같은 실기기 전용 기능은 시뮬레이터에서 동작 안 함).

Run 후 앱이 켜지면, 그 앱은 자동으로 Metro(`npx expo start`)를 찾아 연결한다 — 둘은 별개 프로세스라 **Xcode Run과 `npx expo start`를 둘 다 켜둬야** JS 코드 변경이 실시간으로 반영된다.

## 2026-10-25: 실제 러닝 QA용 내부 빌드 43

사용자가 다음 날 실제 러닝 QA를 위해 현재까지의 작업을 TestFlight로 제출하도록 요청했다. [PR #125](https://github.com/everyware-ie/run-mechuri/pull/125)의 커밋 `7384ccb5f50f1ca888170ee8ac85d5d0a96f7997`을 별도 깨끗한 체크아웃으로 복사하고 잠금 파일대로 의존성을 설치했다. 개인 `.claude/launch.json`과 개발용 생성 iOS 프로젝트는 포함하지 않았다.

최신 커밋의 GitHub CI는 통과했다. 자동 승인 검토가 이번 제출 요청과 main 머지 권한을 별개로 판단해 머지를 거절했다. 따라서 main 머지 없이 위 확정 커밋으로 배포하며, 기존의 머지된 소스 배포 절차와 다른 점을 명시한다.

- 버전: `1.0.0(43)`, 프로필과 채널: `internal-tracking`.
- [EAS 빌드](https://expo.dev/accounts/team-mechuri/projects/mechuri/builds/71681903-baff-49dd-b9c3-ad1ff8c1388d): `FINISHED`.
- [자동 제출](https://expo.dev/accounts/team-mechuri/projects/mechuri/submissions/0cad4ac2-fc95-4f89-b194-0d46cbc0c45f): `FINISHED`. Apple 업로드 완료. 2026-10-25 Apple 조회에서 `VALID / IN_BETA_TESTING`, 미만료 상태를 확인했다. 등록된 내부 테스터가 TestFlight에서 설치할 수 있다. 외부 상태는 `READY_FOR_BETA_SUBMISSION`이며 공개 링크·정식 심사 설정은 변경하지 않았다.
- 기존 아이폰·워치·잠금화면 확장 배포 인증서와 프로파일, EAS의 제출용 API 자격을 재사용했다. 새 인증서나 기기를 등록하지 않았다.

변경은 앱 즉시 재개, 삭제한 잠금화면 현황 복구, 이전 기본 배경 보존, 기록 출처 배지, 배경 선택의 고정 갤러리·촬영 버튼이다. Jest 375개와 Swift 169개, 타입·빌드 설정·문서 검사, 실기기 제작 흐름을 통과했다. 린트는 오류 0개와 기존 경고 30개다.

배포 IPA에서 아이폰·워치·잠금화면 확장의 버전 `1.0.0(43)` 일치, `RunaryInternalTracking=true`, `NSSupportsLiveActivities=true`, 위치 백그라운드 모드를 확인했다. 깊은 서명 검증도 통과했다. IPA SHA-256은 `6e0ab70cc1b2116344423186d1abb9af15eeb7e73195281a2ac7cb840108aa4f`다.

일반 러닝의 워치 운동 세션과 손목을 들었을 때 자동 화면 복귀는 이번 빌드에 추가하지 않았다. Runary 단독 연속 심박을 보장하는 빌드로 안내하지 않는다. [측정 출시 전 검토](../product/features/tracking-release-readiness.md)에 남은 범위를 기록했다.

내일 QA는 아이폰을 소지한 실제 러닝에서 잠금 중 거리·경로 유지, 일시정지 후 즉시 재개, 종료·저장된 기록으로 영상 만들기를 우선 확인한다. 워치 심박이 비어 있다면 별도 운동 앱 사용 여부와 미수신 시각을 함께 남긴다.

## 4. TestFlight로 배포 (팀원들이 실기기에서 테스트)

`eas.json`에 `production` 빌드/제출 프로필이 이미 설정돼 있음(`ascAppId: 6807295594`).

```bash
# 1) 빌드 — Expo EAS 클라우드에서 빌드
npx eas-cli build --platform ios --profile production --non-interactive --no-wait

# 위 명령이 출력하는 빌드 ID(또는 아래로 조회)로 진행 상황 확인
npx eas-cli build:list --platform ios --limit 3

# 특정 빌드 상세 확인 — 주의: build:view는 --non-interactive 플래그를 안 받는다
npx eas-cli build:view <BUILD_ID>

# 2) 빌드 상태가 finished가 되면 제출
npx eas-cli submit --platform ios --profile production --non-interactive --id <BUILD_ID>
```

- 제출 후 애플 쪽 자동 처리(바이러스 검사 등, 사람이 보는 심사 아님)에 5~10분 정도 걸린다. 끝나면 등록된 내부 테스터는 바로 TestFlight 앱에서 설치할 수 있다(우리 팀은 내부 테스터라 별도 "베타 심사"는 안 거침 — 외부 테스터에게 공개할 때만 애플의 베타 심사가 있음).
- `autoIncrement: true`(eas.json)라 빌드 번호는 자동으로 올라간다 — 버전 번호를 직접 안 올려도 됨.
- 확인 링크: `https://appstoreconnect.apple.com/apps/6807295594/testflight/ios`

### 클라우드 무료 한도가 소진됐을 때: 로컬 배포 빌드

2026-09-13 PR #53은 EAS 무료 iOS 빌드 한도 때문에 이 경로로 배포했다. 유료 구독을 추가하지 않았다. 생성된 IPA도 EAS Submit으로 제출할 수 있다.

```bash
brew install fastlane  # 이 맥에 없을 때 한 번만. Xcode·CocoaPods도 필요
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer npx eas-cli build \
  --platform ios --profile production --local --non-interactive --output /private/tmp/mechuri-production.ipa
npx eas-cli submit --platform ios --profile production \
  --path /private/tmp/mechuri-production.ipa --non-interactive --no-wait
npx eas-cli submit:status --platform ios --profile production --json --non-interactive
```

- 머지된 커밋의 깨끗한 체크아웃에서 실행한다. 작업 중 변경이나 개인 파일을 배포에 섞지 않는다.
- 로컬 빌드도 원격 인증서와 원격 빌드 번호를 사용한다. 실패한 빌드 번호는 건너뛸 수 있다.
- 이 날짜의 EAS CLI에서 `--what-to-test` 자동 등록은 Enterprise 플랜 제한으로 제출이 거절됐다. 해당 옵션 없이 제출하고 팀 테스트 안내는 PR에 남겼다.
- `submit` 완료는 Apple 업로드 완료다. `submit:status`의 해당 빌드가 `VALID` / `IN_BETA_TESTING`인지 확인해야 내부 테스트 가능 상태를 확정할 수 있다.
- **1.0.0(17)**: PR #53, merge `be7483b`, Apple 제출 `65bc740a-d749-4105-9405-316d0f4861e9`. 2026-09-13 내부 테스트 가능 상태 확인. 미리보기 원인·해결·측정은 [미리보기 성능 노트](../product/features/preview-performance.md)에 있다.


### 2026-09-13 인코딩·각인 후속 배포 — 1.0.0(18)

- 소스: [PR #54](https://github.com/everyware-ie/run-mechuri/pull/54), merge `5b704ce212e018bfdd4a8490135df8f8067b40a4`.
- 변경: 앱 전환·화면 잠금 중 인코딩과 보관함 저장, 완성 프레임 재사용, 최초 코너·최근 선택 각인 기본값. 시스템 진행 안내의 자동 숨김은 공개 API 제약으로 미적용.
- 로컬 production 빌드 성공. IPA의 `1.0.0(18)`·bundle ID·processing 모드·continued processing 식별자·JS 번들 포함 확인.
- [EAS 제출](https://expo.dev/accounts/team-mechuri/projects/mechuri/submissions/964812d4-36be-461a-9f36-49b682735c44): `FINISHED`. 2026-09-13 Apple 조회에서 `VALID` / `IN_BETA_TESTING`, 미만료 상태 확인. 등록된 내부 테스터가 TestFlight에서 업데이트할 수 있다.
- IPA SHA-256: `903bb27553b818b7ce7e9f903672f4d3d8ff62a25f6109ecf7bcb0c4d03f6db4`.
- 구현·검증·제약은 [인코딩 성능 노트](../product/features/encoding-performance.md), [각인 편집 노트](../product/features/result-editing.md)에 기록한다. 개발 기기에서 약 28.4% 단축과 전체 360프레임 픽셀 일치를 확인했으며, 모든 기기·입력에 같은 속도를 보장하지 않는다.

## 5. 자주 쓰는 확인 명령 (커밋 전)

```bash
node_modules/.bin/tsc --noEmit          # 타입 체크
node_modules/.bin/eslint src/ modules/  # 린트
cd .. && python3 scripts/check-docs.py  # 문서 정합성 (docs/ 건드렸을 때)
```

Swift 파일은 Xcode 없이 문법만 빠르게 확인하고 싶을 때(전체 빌드 없이):

```bash
xcrun swiftc -parse modules/route-renderer/ios/RouteRendererModule.swift
```

`No such module 'ExpoModulesCore'` 에러는 무시해도 된다 — CocoaPods로만 링크되는 모듈이라 이 명령으로는 못 찾는 게 정상이고, 문법 자체(괄호 짝, 타입 등)만 확인하는 용도다. 실제 컴파일 확인은 Xcode Run으로.


## 2026-09-20: Runary 개발 앱 설치

표시 이름을 Runary로 바꾸고 첫 실행 안내·홈에 개인정보 처리방침 링크를 추가했다. iPhone Debug 빌드 성공 후 연결된 개발 아이폰에 설치했다. Expo app.json과 로컬 생성 iOS Info.plist의 CFBundleDisplayName·건강 권한 안내를 맞췄다. 배포 빌드는 app.json 설정을 사용한다. 번들 ID는 com.mechuri.runmechuri로 유지했다.

오늘 편집 QA 수정은 사용자가 확인 완료했다. 이 설치 시점에는 로컬 QA용이었고, 이후 PR #62·#63을 머지해 아래의 빌드 23으로 TestFlight 내부 배포를 완료했다. 기능 근거와 검증은 [처리방침 링크](../product/features/privacy-policy-link.md), [제품명 반영](../product/features/runary-display-name.md)에 기록했다.


## 2026-09-20: 출시 준비 배포 1.0.0(23)

### 소스와 변경

- [PR #62](https://github.com/everyware-ie/run-mechuri/pull/62): 경로 선택 박스의 이동·확대·회전 동기화, 원라인 기본 너비 보정, 러닝 데이터 크기 슬라이더, 항목별 터치 영역, 이동 후 되튀는 현상 제거, 전체 미리보기에서 대상 전환 시 접힘 상태 유지.
- [PR #63](https://github.com/everyware-ie/run-mechuri/pull/63): Runary 표시 이름·화면 문구, 첫 실행·홈의 처리방침 링크, 공개 Notion 이름과 새 허브 주소 반영.
- 배포 소스: `a280271a38a2d2b3b1450631218360957c95babe`. 머지된 main의 별도 깨끗한 체크아웃에서 기존 잠금 파일로 의존성을 설치하고 로컬 production 빌드를 실행했다.

### 검증

사용자가 오늘 편집 QA 항목을 확인 완료했다. 타입, 미리보기·편집 회귀 검사, 문서 검사와 diff 공백 검사가 통과했다. iOS Debug 빌드·개발 기기 설치도 완료했다. 전체 린트에는 기존 오류 16개·경고 5개가 남아 있으며 이번 변경에서 추가된 오류는 없다.

빌드 중 Expo Doctor는 최신 권장 패치와 다른 의존성 21개를 보고했다. 배포 직전 의존성 변경을 추가하지 않고 검증한 잠금 파일을 유지했다. [확인 필요] 패치 업데이트는 별도 작업에서 호환성·회귀 검증 후 진행한다.

### 제출 상태

로컬 production 빌드가 성공했다. IPA의 표시 이름 `Runary`, 버전 `1.0.0(23)`, 기존 bundle ID `com.mechuri.runmechuri`, processing 모드·JS 번들 포함을 확인했다. macOS 신뢰 저장소 접근이 가능한 환경에서 `codesign --verify --deep --strict`가 통과했다.

- IPA SHA-256: `06832392975d0a685ed4dc994949caf93358f56abcd71e68fb130f434fd7470b`.
- [EAS 제출](https://expo.dev/accounts/team-mechuri/projects/mechuri/submissions/55e05c3c-b903-4336-a06b-9ea5b1e44431): `FINISHED`, 2026-09-20 22:46 KST Apple 업로드 완료.
- 2026-09-20 Apple 조회에서 빌드 `23`이 `VALID` / `IN_BETA_TESTING`, 미만료 상태임을 확인했다. 등록된 내부 테스터는 TestFlight에서 업데이트할 수 있다. 외부 상태는 `READY_FOR_BETA_SUBMISSION`이다.

### 9월 22일 외부 공개 인계

2026-09-20 Apple 조회에서 기존 빌드 `1.0.0(18)`은 `BETA_APPROVED`, 빌드 `1.0.0(22)`는 `READY_FOR_BETA_SUBMISSION`이었다. 이전 빌드 승인을 이번 빌드의 외부 배포 완료로 간주하지 않는다.

사용자는 외부 베타 공개 설정을 다른 팀원에게 요청하거나 다음에 진행하기로 했다. 앱 관리 Apple 계정으로 [App Store Connect의 TestFlight](https://appstoreconnect.apple.com/apps/6807295594/testflight/ios)에 로그인하여 이번 빌드를 외부 베타 그룹에 추가하고, 표시되는 베타 심사·테스트 시작 절차를 진행한다. 공개 링크에서 새 빌드를 설치할 수 있는지 확인한 뒤 출시 안내에 사용한다. 이번 작업에서는 공개 링크 변경이나 스레드·지인 대상 메시지를 보내지 않았다.


## 2026-09-22: 빌드 23을 외부 베타에 공개 (출시)

**지민이 회의 중에 빌드 `1.0.0(23)`을 외부 베타 그룹에 추가했고, 베타 심사 없이 바로 공개됐다.** 위 "9월 22일 외부 공개 인계"에 남긴 절차를 그대로 수행한 것이다.

심사를 다시 받을 것으로 예상했으나 그러지 않았다. 빌드 18과 23이 둘 다 `1.0.0`이고 18이 9/13에 승인받았기 때문으로 보인다. **결정과 배경은 [공개 링크를 열었다](../decisions/2026-09-22-public-launch.md)에 있다.**

현황은 App Store Connect 앱에서 조회할 수 있다.


## 2026-09-22: 아이콘 배포 1.0.0(25)

### 소스와 변경

- [PR #68](https://github.com/everyware-ie/run-mechuri/pull/68): 아이콘과 스플래시를 Runary R 마크로 교체. 코드 변경 없이 자산 4개뿐이다.
- 배포 소스: `19e8d38` (main).

### 빌드 번호가 24를 건너뛴다

첫 시도에서 클라우드 빌드가 실패했는데 그 과정에서 번호를 하나 먹었다. **24는 존재하지 않는다.**

### 클라우드 빌드를 못 써서 로컬로 빌드했다

```
This account has used its iOS builds from the Free plan this month
```

**EAS 무료 플랜의 이번 달 iOS 빌드 한도가 소진됐다.** 2026-10-01에 초기화된다. 그래서 `--local`로 이 맥에서 빌드했다.

```bash
npx eas-cli build --platform ios --profile production --local --non-interactive
```

산출물은 같은 `.ipa`이므로 제출에는 차이가 없다. 다만 **클라우드 빌드보다 오래 걸리고(약 20분) 맥의 Xcode 상태에 좌우된다.**

### Xcode 경로 문제

`xcode-select`가 Xcode가 아니라 CommandLineTools를 가리키고 있어 `xcodebuild`가 동작하지 않았다.

```
xcode-select: error: tool 'xcodebuild' requires Xcode, but active developer
directory '/Library/Developer/CommandLineTools' is a command line tools instance
```

**이번에는 환경변수로 우회했다.** 바꾸려면 `sudo`가 필요해서 작업자 확인 없이는 못 고친다.

```bash
export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
```

`[확인 필요]` **근본적으로는 한 번 고쳐 두는 편이 낫다.** 로컬 빌드를 계속 쓸 것이라면 매번 환경변수를 붙이게 된다.

```bash
sudo xcode-select -s /Applications/Xcode.app/Contents/Developer
```

### 검증

빌드된 `.ipa`를 풀어 확인했다.

| | |
|---|---|
| 버전 | `1.0.0` 빌드 `25` |
| 표시 이름 | `Runary` |
| 번들 ID | `com.mechuri.runmechuri` |
| 아이콘 | 120×120 `AppIcon60x60@2x.png`, **알파 채널 없음** |
| 크기 | 59.2 MB |

**아이콘에 알파가 있으면 애플이 반려한다.** 원본 SVG를 PNG로 변환할 때 알파 채널이 남길래 직접 걷어냈다.

### 제출 상태

- [EAS 제출](https://expo.dev/accounts/team-mechuri/projects/mechuri/submissions/cf674177-011d-49bb-83ba-7124b1d3d616): 2026-09-22 Apple 업로드 완료.
- **내부 테스터는 애플 자동 처리(5~10분) 후 설치할 수 있다.**
- 제출 시점에는 외부 그룹에 넣지 않았다. 다음 날 바뀌었다(아래).

### 2026-09-23: 공개 링크를 빌드 25로 바꿨다

**지민이 빌드 `1.0.0(25)`로 공개 링크를 열었다.** 9/22에 연 것은 아직 메추리 아이콘이던 빌드 23이었으므로, **공개 링크에서 받는 앱이 이제 R 마크를 단다.**

`[확인 필요]` **베타 심사를 거쳤는지는 확인되지 않았다.** 빌드 23은 같은 `1.0.0`이라 심사가 생략됐는데, 25는 아이콘과 스플래시가 바뀌어서 다를 수 있다. App Store Connect에서 빌드 25의 외부 상태를 보면 알 수 있다. (2026-09-23 phs00)


## 2026-10-03: 영상 배경 배포 1.0.0(26)

### 소스와 변경

- [PR #73](https://github.com/everyware-ie/run-mechuri/pull/73): 갤러리에서 고른 영상을 배경으로 쓴다. 사진처럼 확대·이동하고, 미리보기에서 소리 없이 재생하며, 결과 영상에서도 배경이 움직인다. 새 네이티브 모듈 expo-video가 들어갔다.
- 배포 소스: `90d3ab6` (main). 머지한 main을 별도 사본으로 받아 `npm ci` 후 빌드했다.

구현과 실기기 확인은 [영상 배경 노트](../product/features/video-backgrounds.md)에 있다.

### 클라우드 빌드로 돌아왔다

10/1에 EAS 무료 한도가 초기화돼서 **이번에는 클라우드 빌드가 됐다.** 대기 약 30초, 빌드 약 6분이 걸렸다. 지난번 로컬 빌드(약 20분)보다 빠르고 맥 상태와 상관없다.

- [EAS 빌드](https://expo.dev/accounts/team-mechuri/projects/mechuri/builds/98ac53cb-0ff4-4e95-9aae-8a1d6a5a749e): `FINISHED`, 빌드 번호 `26`, 커밋 `90d3ab6`

### 제출 상태

- [EAS 제출](https://expo.dev/accounts/team-mechuri/projects/mechuri/submissions/4cadc4ed-dbef-4915-a892-c374655406b0): 2026-10-03 Apple 업로드 완료.
- 2026-10-03 Apple 조회에서 빌드 `26`이 `VALID` / `IN_BETA_TESTING`, 미만료 상태임을 확인했다. **등록된 내부 테스터는 TestFlight에서 업데이트할 수 있다.** 외부 상태는 `READY_FOR_BETA_SUBMISSION`이다.
- **내부 테스터에게만 배포한다.** 공개 링크는 빌드 25 그대로다.

### 공개 링크는 아직 25다

**영상 배경은 개인정보 처리방침과 FAQ가 다루는 범위를 넓힌다.** 그래서 두 문서를 먼저 고쳤다([공개 문서 기록](public-docs-log.md)). 공개 링크를 26 이후 빌드로 바꾸는 일은 지민이 한다(2026-10-03 사용자).


## 2026-10-04: 스토리형 편집 1단계 배포 1.0.0(27)

### 소스와 변경

사용자가 1단계 핵심 QA를 마친 뒤 이 완료본을 먼저 배포하고 2단계를 이어 진행하도록 요청했다. 배포 소스는 `3cf64d9d3881998a25561ce31dcff90c126c1ebc`(main, PR #89 포함)다. 별도 깨끗한 체크아웃에서 기존 잠금 파일대로 `npm ci` 후 production 클라우드 빌드를 요청했다. 개인 설정과 측정용 앱 진입점은 포함하지 않는다.

- [PR #75](https://github.com/everyware-ie/run-mechuri/pull/75)·[PR #76](https://github.com/everyware-ie/run-mechuri/pull/76): 사진·영상 결과물의 두 프레임 병렬 생성. 출력 규격·인코더 설정 유지, 메모리·발열 보호 시 직렬 전환. 영상의 측정된 압축 픽셀 차이는 사용자 수용 범위와 함께 [성능 노트](../product/features/export-parallel-rendering.md)에 남겼다.
- [PR #78](https://github.com/everyware-ie/run-mechuri/pull/78)·[PR #79](https://github.com/everyware-ie/run-mechuri/pull/79): 스토리형 편집 1단계, 자유 문구·도구·시트·세로 크기 슬라이더·숨기기·되돌리기와 옛 저장분 호환.
- PR #80~#86: 되돌리기, 핀치 후 실수로 숨기기 방지, 배경 변경·초안 저장·보관함 저장/삭제·사진 앱 저장·인스타그램 공유의 오류와 겹친 요청 처리.
- [PR #87](https://github.com/everyware-ie/run-mechuri/pull/87)~[PR #89](https://github.com/everyware-ie/run-mechuri/pull/89): 공유 카드도 편집한 전체 내용 기준으로 표시, 완료 전 문구·크기 자동 저장, 문구 탭 재편집과 슬라이더 일시 정지 보완.

### 검증

[1단계 묶음 QA](../product/features/story-editor-stage1-qa-wrapup.md)의 실제 기기·생성 영상 확인과 사용자 직접 확인을 완료했다. 테스트 21개 묶음·195개 항목, 타입·린트·문서·CI 통과(린트 오류 0개, 기존 경고 32개). 큰 글자·다른 기기, 실제 인스타그램 공유·복귀와 최신 Release 기기 통합 확인은 내부 테스트의 남은 항목이며 완료로 처리하지 않는다.

### 빌드와 제출

- [EAS 빌드](https://expo.dev/accounts/team-mechuri/projects/mechuri/builds/5e913f00-f7ef-4475-ac5c-d4f675fe1923): `FINISHED`. 버전 `1.0.0`, 빌드 `27`, 커밋 `3cf64d9` 확인. IPA의 표시 이름·번들 ID·processing 모드·백그라운드 식별자·JS 번들과 앱·프레임워크 서명 검증 통과.
- IPA SHA-256: `f732b7054ab25e5b5e8db4715f8ff1231e871670c869b9c33eb90efb2de0b63e`.
- [EAS 제출](https://expo.dev/accounts/team-mechuri/projects/mechuri/submissions/c59f0d9e-d8c5-4d71-a338-be7088e6d1fa): `FINISHED`, 2026-10-04 12:49 KST Apple 업로드 완료. 2026-10-04 Apple 조회에서 빌드 `27`이 `VALID` / `IN_BETA_TESTING`, 미만료 상태임을 확인했다. 등록된 내부 테스터는 TestFlight에서 업데이트할 수 있다. 외부 상태는 `READY_FOR_BETA_SUBMISSION`이며 공개 링크는 빌드 25다.
- 내부 테스터용 배포다. 공개 링크 변경은 기존처럼 지민에게 인계하며 이번 작업에서 바꾸지 않는다. 다음 작업은 편집 2단계(선 색·두께, 폰트·글자 색)다.

## 2026-10-04: 편집 2단계·구간 점등 배포 1.0.0(29)

### 소스와 변경

사용자가 배포를 요청해 최신 main `5b40441b42511f12df6928d7ea0eba010174f93f`의 깨끗한 별도 체크아웃으로 production 빌드를 완료했다. 개인 설정 `.claude/launch.json`은 포함하지 않는다.

- [PR #92](https://github.com/everyware-ie/run-mechuri/pull/92): 경로 그림의 색·두께와 러닝 데이터·문구의 폰트·글자 색 선택. 초안·다시 편집·되돌리기·미리보기·영상에 같은 값을 연결한다.
- [PR #93](https://github.com/everyware-ie/run-mechuri/pull/93): 화면상의 선 길이가 아니라 실제 기록 거리로 구간을 나눈다. 거리 경계와 완주 끝점을 표시한다.
- [PR #95](https://github.com/everyware-ie/run-mechuri/pull/95): 큰 검정 테두리 대신 경로색의 작은 발광 표식을 사용한다. 구간 도달 순간 짧게 밝아지며 미리보기·썸네일·새 영상에 같은 표현을 적용한다.

### 검증과 남은 범위

최신 코드의 CI(타입·린트·테스트·문서)는 통과했다. 구현 단계에서 테스트 222개/26개 묶음, 린트 오류 0개(기존 경고 32개), iOS Debug 빌드와 iPhone 11 Pro의 미리보기·새 영상 검증을 완료했다. 민트색 새 영상은 1080×1920·30fps·12초·360프레임 전체 디코딩을 확인했다. 상세 범위는 [편집 2단계](../product/features/story-editor-stage2.md), [구간 거리 표시](../product/features/segment-lighting-markers.md), [발광 표식](../product/features/segment-lighting-glow.md)에 있다.

다른 화면 크기·큰 글자 설정·모든 사진/영상 배경 조합·실제 인스타그램 공유·복귀는 이번 검증 범위에 포함하지 않았다. 기존 백그라운드 인코딩 안내 배너의 글자 대비는 [QA 기록](qa-log.md)의 후속 항목이다. 기존 MP4는 바뀌지 않고 새로 생성한 영상부터 수정 사항이 들어간다.

### 빌드와 제출

첫 시도는 Expo 인증서 준비 단계의 일시적인 `Service Unavailable`로 종료됐다. 원격 번호 28만 소모됐고 빌드·Apple 업로드는 생성되지 않았다. 재시도에서 번호 29를 배정받았다.

- [EAS 빌드](https://expo.dev/accounts/team-mechuri/projects/mechuri/builds/be1c4b50-7acd-41c1-9af5-a5ed03d357a3): `FINISHED`. 버전 `1.0.0`, 빌드 `29`, 소스 커밋 `5b40441` 확인. IPA의 표시 이름·번들 ID·processing 모드·백그라운드 식별자·JS 번들과 앱·프레임워크 서명 검증 통과.
- IPA SHA-256: `bc42c969e6b8a5ccbc44827388e91a598d2be8facd9ba1a85c5c5664ddffc0c5`.
- [EAS 제출](https://expo.dev/accounts/team-mechuri/projects/mechuri/submissions/c2af5c11-d310-4172-b1d5-c43ec435c43b): `FINISHED`, 2026-10-04 17:51 KST Apple 업로드 완료. 2026-10-04 17:54 KST Apple 조회에서 빌드 `29`가 `VALID` / `IN_BETA_TESTING`, 미만료 상태임을 확인했다. 등록된 내부 테스터는 TestFlight에서 업데이트할 수 있다. 외부 상태는 `READY_FOR_BETA_SUBMISSION`이다.
- 내부 테스터용 배포다. 외부 공개 링크 변경·베타 심사·공개 링크 확인은 기존 지민 인계 범위를 유지한다.


## 2026-10-04: 손그림·내 스타일과 편집 도구 배포 1.0.0(30)

### 소스와 변경

사용자가 TestFlight 배포를 요청해 [PR #100](https://github.com/everyware-ie/run-mechuri/pull/100)을 main에 머지했다. 배포 소스는 `52513c89260c0ad896c232eded659734a305030b`다. 별도 깨끗한 체크아웃에서 기존 잠금 파일대로 `npm ci` 후 production 클라우드 빌드를 요청했다. 개인 설정 `.claude/launch.json`과 진단용 파일은 포함하지 않는다.

- [PR #98](https://github.com/everyware-ie/run-mechuri/pull/98): 펜·형광·네온 손그림, 내 스타일 저장·적용·삭제와 다듬기 값 보관, 선택색을 유지하는 불빛 러너의 밝은 중심·주변 발광. 미리보기·썸네일·새 영상에 함께 적용한다.
- [PR #100](https://github.com/everyware-ie/run-mechuri/pull/100): 손그림 획별 선택·이동·크기·붓·색·굵기 수정·삭제. 경로와 러닝 데이터 프리셋을 상단에 두고 아래에는 세부 조절을 남긴다. 그리기 진입 시 캔버스 흔들림과 빈 손그림 안내를 제거했다. 원형 화살표 되돌리기를 통일하고 경로·러닝 데이터의 배치 복원은 더 보기 메뉴로 옮겼다.

### 검증과 남은 범위

배포 소스의 main CI에서 타입·린트·전체 테스트·문서 검사가 통과했다. 최종 테스트는 31개 묶음·249개, 린트 오류 0개·기존 경고 30개다. 구현 중 iOS Debug 빌드와 iPhone 11 Pro에서 핵심 편집 흐름을 확인했고, 사용자가 획 이동·핀치·크기 슬라이더가 정상이라고 확인했다.

PR #98의 새 민트 영상은 1080×1920·30fps·12초·360프레임 디코딩과 손그림 합성을 확인했다. 후속 획 이동·크기 변환의 새 영상 픽셀 비교는 아직 하지 않았다. 다른 기기 크기·큰 글자 설정·사진/영상 배경의 모든 조합, 러닝 데이터 프리셋의 직접 좌우 스와이프는 남은 내부 QA다. 자세한 확인 범위는 [편집 3단계](../product/features/story-editor-stage3.md), [손그림 획 편집](../product/features/hand-stroke-editing.md), [편집 도구 상단 선택](../product/features/editor-context-toolbar.md)에 있다. 기존 MP4는 바뀌지 않는다.

### 빌드와 제출

EAS의 소스·버전·빌드 번호와 Apple의 처리 상태를 확인했다. IPA CDN 다운로드가 반복해서 멈춰 로컬 IPA 전체 무결성·서명 확인은 마치지 못했다. 이 검증은 완료로 처리하지 않는다.

- [EAS 빌드](https://expo.dev/accounts/team-mechuri/projects/mechuri/builds/0cf511c5-39d6-4ebe-8ad9-9a09d9e17e6d): 빌드 번호 `30`, 버전 `1.0.0`, 커밋 `52513c8`를 확인했고 `FINISHED`다.
- [EAS 제출](https://expo.dev/accounts/team-mechuri/projects/mechuri/submissions/c55aca58-72bf-45e2-9449-64afc576217e): Apple 업로드 완료. 2026-10-04 22:24 KST 업로드된 빌드 `30`이 Apple 조회에서 `VALID` / `IN_BETA_TESTING`, 미만료 상태임을 확인했다. 등록된 내부 테스터는 TestFlight에서 업데이트할 수 있다. 외부 상태는 `READY_FOR_BETA_SUBMISSION`이다.
- 내부 테스터용 배포다. 이번 작업에서 외부 공개 설정은 바꾸지 않았다. 같은 조회에서 빌드 `29`의 외부 상태는 `IN_BETA_TESTING`이었다. 외부 공개 링크 변경·베타 심사·공개 링크 확인은 기존 지민 인계 범위를 유지한다.

## 2026-10-05: 색상 선택과 자체 러닝 측정 내부 배포

### 소스와 변경

사용자가 PR 머지 후 TestFlight 제출까지 요청했다. 배포 소스는 `544dfa86b83004449fd2c068bf7a3aa1f680506b`(main)다. 별도 깨끗한 체크아웃에서 기존 잠금 파일대로 `npm ci` 후 `internal-tracking` 프로필로 클라우드 빌드를 요청했다. 개인 설정 `.claude/launch.json`은 포함하지 않는다.

- [PR #104](https://github.com/everyware-ie/run-mechuri/pull/104): 경로 자유 색상 선택, HEX 입력과 저장 연결, 색상 선택·되돌리기·내 스타일 적용과 영상 보관 안정성 개선.
- [PR #105](https://github.com/everyware-ie/run-mechuri/pull/105): 자체 러닝 측정, Apple 지도, 선택적 워치 운동 세션·심박·제어, 내부 기록 저장·복구와 권한 화면. 상태 조회·GPS 준비·저장 실패·워치 연결의 안정성 보완을 함께 포함한다.

`internal-tracking`은 `RUNARY_INTERNAL_TRACKING=1`을 적용해 자체 측정 진입·위치 백그라운드 모드·워치 앱을 포함한다. 일반 `production`에는 자체 측정 진입이 없다. 이 빌드는 팀 내부 테스트용이며 공개 링크·외부 베타 그룹 배포 대상이 아니다.

### 서명 준비

첫 시도는 EAS의 워치 HealthKit 자동 등록에서 Apple API 요청 형식 오류로 종료됐다. [Apple 공식 capability 생성 API](https://developer.apple.com/documentation/appstoreconnectapi/bundleidcapabilitycreaterequest/data-data.dictionary/attributes-data.dictionary)를 사용해 새 `com.mechuri.runmechuri.watch` 식별자의 HealthKit을 등록했다. 이어서 유효한 기존 아이폰 배포 인증서를 재사용하고, 별도 워치 App Store 배포 프로파일을 생성해 EAS에 연결했다. 새 배포 인증서를 만들거나 기존 인증서를 폐기하지 않았다.

준비 중 번호 `31`~`33`을 소모했지만 클라우드 빌드·Apple 업로드는 생성되지 않았다. `34`부터 실제 클라우드 빌드를 실행했다. 워치 **배포** 프로파일 준비와 이전에 막혔던 **개발** 프로파일·워치 실기기 QA 완료는 서로 다르다.

### 검증과 남은 범위

배포 소스의 두 PR CI에서 타입·린트·테스트·문서 검사가 통과했다. 구현 단계의 앱 테스트 39개 묶음·299개, Swift 합성 검사 44개, 공개/내부 설정 검사와 아이폰·워치 전체 무서명 Debug 컴파일을 통과했다. 린트는 오류 0개·기존 경고 30개다. 실기기에서 지도 탐색·위치 복귀·일시정지·종료 저장·기록 재진입을 확인했다.

실제 워치 설치·심박 전달과 야외 GPS 정확도·이동 중 잠금/백그라운드 수신·배터리 소모는 아직 확인하지 않았다. 내부 측정 기록을 기존 결과물 편집으로 연결하는 기능도 이번 범위 밖이다. 세부 확인 범위는 [자체 측정 구현 노트](../product/features/internal-run-tracking.md)와 [내부 측정 QA](internal-run-tracking-qa.md)에 있다.

### 빌드와 제출

- [EAS 빌드](https://expo.dev/accounts/team-mechuri/projects/mechuri/builds/43203e2d-5365-4553-a4f4-b1a4c3d9fb58): `FINISHED`. 버전 `1.0.0`, 빌드 `34`, 소스 `544dfa8`, 프로필·채널 `internal-tracking`을 확인했다.
- IPA에서 아이폰 `com.mechuri.runmechuri`와 동봉 워치 `com.mechuri.runmechuri.watch`의 버전·빌드 번호 `1.0.0(34)` 일치, 내부 측정 플래그·위치/processing 모드·워치 workout-processing 모드·JS 번들을 확인했다. 워치 프로파일의 팀 `BT2KSYYPDF`와 HealthKit 권한, 배포용 `get-task-allow=false`도 확인했다. 아이폰·워치 `codesign --verify --deep --strict` 검사가 통과했다.
- IPA SHA-256: `25e871c0a4004deb559a7678922afb96d3cc67efb581a7cbf75e6ad8fdd84932`.
- [EAS 제출](https://expo.dev/accounts/team-mechuri/projects/mechuri/submissions/7130d14e-040d-4338-9140-61850cb77183)은 대기열에서 시작되지 않아 `CANCELED`를 확인한 뒤 직접 업로드로 전환했다. EAS 제출 완료로 기록하지 않는다.
- [Apple 공식 업로드 도구](https://developer.apple.com/help/app-store-connect/manage-builds/upload-builds/)인 Xcode `altool`의 사전 검증이 `VERIFY SUCCEEDED`로 통과했다. 같은 IPA·배포 API 인증으로 업로드를 진행하며 임시 인증 파일은 사용 후 제거한다. 2026-10-05 22:49 KST `UPLOAD SUCCEEDED`를 확인했다. Delivery UUID는 `22de49b0-d120-4de0-b1a3-2924cb1a5779`다. 임시 인증 파일도 제거됐다. 2026-10-05 22:55 KST Apple 조회에서 빌드 `34`의 `VALID` / `IN_BETA_TESTING`, 미만료 상태를 확인했다. 등록된 내부 테스터는 TestFlight에서 업데이트할 수 있다.
- 외부 상태는 `READY_FOR_BETA_SUBMISSION`이다. 이번 작업에서 공개 링크·외부 그룹 배정은 변경하지 않았다. 자체 측정 빌드는 팀 내부 테스트로 제한한다.
- EAS의 상태 조회가 빌드 번호로 연결한 제출 ID는 취소된 요청에도 표시될 수 있다. 이번 실제 업로드 증거는 위 Apple Delivery UUID와 Apple 빌드 처리 상태이며 EAS 제출의 `FINISHED`를 뜻하지 않는다.


## 2026-10-07: 건강 앱 심박·자동 워치 상태 갱신 개발 설치

- 작업 브랜치: `phs00/fix/health-heart-permissions`, 현재 작업 변경에서 로컬 Debug 빌드. PR·커밋·TestFlight 제출은 이번 설치에서 생성하지 않았다.
- 아이폰·워치 동봉 개발 앱 `1.0.0(1)`에 건강 앱 심박 고정·권한 요청 제어·워치 표시를 반영했다. 사용자 승인으로 등록한 Apple Watch SE와 기존 인증서·개발 프로파일을 사용했다. 새 인증서 생성·폐기는 하지 않았다.
- 후속 개발 사본 `1.0.0(2)`에서 자동 상태 갱신·워치 시작 요청·빈 값 `-`·운동 세션 없는 워치 실행 요청을 확인했다. iOS 실행 성공 콜백과 실제 워치 자동 전면 미표시를 구분했다.
- 최종 개발 사본은 아이폰·워치 빌드 번호를 `1.0.0(3)`으로 맞춰 설치 버전을 구분한다. 기존 개발 자격으로 두 앱을 서명하고 깊은 서명 검증을 통과했다. 이 번호는 로컬 QA 사본의 번호이며 EAS 배포 번호를 바꾸지 않는다.
- 검증: Swift 90개·전체 Jest 308개·타입·설정·문서·diff·아이폰/워치 Debug 빌드 통과. 린트 오류 0개·기존 경고 30개. 미러링에서 GPS 준비·시작·종료 저장·건강 앱 옵션 없음·하이픈을 확인했다.
- 개발 서버는 내부 플래그를 켠 LAN 8081에서 실행하고 `packager-status:running`을 확인했다. 기존 앱을 삭제하지 않고 업데이트한다.
- 남은 확인: 최신 워치 빌드의 실제 응답, 워치 시작·종료·새 시작의 양방향 반영, 다른 운동 앱 세션 유지와 심박 지연. 자동 전면 표시는 실기기에서 미통과이며 `startWatchApp`는 Apple 문서상 백그라운드 실행 요청이다. [구현·실기기 결과](../product/features/health-heart-permissions.md#건강-앱-읽기를-유지한-워치-실행-탐색), [QA](internal-run-tracking-qa.md#2026-10-07-워치-상태-갱신과-실행-요청-검증).


### 후속: 워치 개발 앱 실제 직접 설치

2026-10-07 23:20 KST, 새 워치 기기 정보에서 개발자 모드·개발 서비스 사용 가능을 확인하고 기존 서명 워치 앱 `1.0.0(3)`을 CoreDevice로 직접 업데이트 설치했다. 워치의 실제 앱 조회에서 빌드 `3`을 확인했고 직접 실행 후 아이폰 러닝 로그에 최신 워치의 응답이 들어왔다. 개발 기기 등록·인증서·프로파일을 새로 만들지 않았다. 아이폰 앱과 진행 중인 기록도 유지했다. Xcode의 별도 기기 화면 캡처 채널은 시간 초과했으므로 직접 캡처는 완료하지 못했다. 세부 근거와 남은 실제 화면 검증은 [구현 노트](../product/features/health-heart-permissions.md#실제-워치-설치응답-확인)에 있다.

## 2026-10-08: 워치 화면 복귀 실험 개발 설치

사용자가 작업 재개를 요청했다. 내부 플래그·LAN 8081 개발 서버를 재개하고 iOS 번들을 확인했다. 기존 개발 자격으로 서명한 위치 세션 실험 워치 앱을 직접 설치했다. 사용자가 자동 화면 복귀 미통과를 확인해 이 실험은 제품에 넣지 않는다.

사용자가 Runary 운동 세션 검증을 선택한 뒤 운동 실험 워치를 동봉한 개발 사본 `1.0.0(4)`의 아이폰 업데이트 설치를 완료했다. 워치 직접 설치는 제어 채널 준비 단계의 시간 초과로 실패했다. 사용자가 이전 `GPS 실험 시작` 버튼이 남아 있음을 확인했으므로 워치 4번 설치를 완료로 기록하지 않는다.

일반 러닝 제어를 뺀 단일 버튼 운동 실험의 개발 사본 `1.0.0(5)`을 준비했다. 워치 컴파일과 아이폰·워치 깊은 서명 검증은 통과했지만 기기 설치는 아직 수행하지 않았다. 기존 프로파일·인증서를 재사용했으며 앱 삭제·기기 초기화·새 개발 기기 등록·TestFlight 제출은 없다. 실제 설치와 화면 복귀는 워치 개발 연결 복구 뒤 검증한다. [QA 기록](internal-run-tracking-qa.md#2026-10-08-화면-복귀-실험과-설치-상태-확인).

### 후속: 운동 실험 4번 확인과 건강 저장소 진단 6번 설치

새 WatchConnectivity 응답과 세션 진단으로 운동 실험 워치 4번의 실제 반영·실행·3분 종료를 확인했다. 직접 설치 실패 뒤 아이폰 동봉 앱이 갱신된 결과와 이전 GPS 앱 잔류 제보를 구분한다. 사용자는 양방향 러닝 연동을 확인했지만 앱 목록 이후 자동 복귀는 미통과다.

워치에서 건강 저장소의 심박과 수신 건수를 확인하는 임시 개발 사본 `1.0.0(6)`을 준비했다. 일반 러닝 제어를 유지하며 단일 버튼 5번은 설치하지 않았다. `/private/tmp/runary-workout-heart-store-probe.swift`를 임시 생성 소스에 적용해 워치 타깃 Debug 컴파일을 통과한 뒤 생성 소스·Info.plist를 복원했다. 기존 아이폰 4번 바이너리와 새 워치 바이너리를 동봉하고 두 앱을 6번으로 맞춰 기존 인증서·프로파일로 서명·깊은 검증했다. 제품의 워치 원본은 진단 코드로 바꾸지 않았다.

2026-10-08 21:40 KST 미러링에서 진행 중인 러닝이 없음을 확인한 뒤 아이폰 업데이트 설치를 완료했고 앱 조회에서 `1.0.0(6)`을 확인했다. 워치 직접 설치는 20초 제한 안에 개발 제어 채널을 준비하지 못했다. 페어링 설치 완료와 워치의 새 심박 진단 결과는 확인 대기다. 새 기기 등록·인증서 생성·기록 삭제·TestFlight 제출은 없다. LAN 8081의 개발 서버 응답도 확인했다. [현재 QA 결과](internal-run-tracking-qa.md#후속-운동-세션-실행양방향-연동과-심박-진단).

후속 사용자 확인에서 워치 앱을 종료·재실행하면 6번의 새 `워치 건강 심박` 항목이 나타났고 운동 실험 중 숫자·수신 건수가 나왔다. 새 워치 진단의 실제 반영과 저장소 읽기 확인을 완료했다. 직접 개발 채널 설치 실패와 페어링 경로의 실제 반영을 구분한다. 아이폰 개발 앱은 미러링에서 LAN 번들을 받아 실행됐고 기존 보관함 21개를 확인했다. 아이폰 심박 직접 전달은 아직 포함되지 않았다.

### 건강 저장소 직접 전달 개발 사본 7번·QA 사본 8번

사용자 승인 후 워치 건강 저장소 심박을 아이폰 기록으로 전달하는 제품 코드를 추가했다. 새 공통 Swift 파일을 기존 Pods 컴파일 목록에 반영하고 아이폰·워치 전체 Debug 빌드를 통과했다. 워치 생성 소스·읽기 설명·HealthKit capability도 플러그인과 맞췄다. 기존 프로파일·인증서로 제품 개발 사본 `1.0.0(7)`의 깊은 서명 검증을 완료했다. 이 사본은 운동 쓰기 설명과 workout-processing 모드를 포함하지 않는다.

실기기 QA에는 같은 아이폰 수신 코드와 최대 3분 운동 실험 워치를 묶은 `1.0.0(8)`을 사용한다. 임시 QA 코드는 `/private/tmp`에만 보관하며 생성 워치 소스·Info.plist는 제품 기준으로 복원한다. 러닝 종료·잠금 확인 뒤 22:46 KST 아이폰 업데이트 설치를 완료하고 실제 앱 버전 8번·개발 서버 연결·보관함 유지를 확인했다.

첫 테스트에서 워치에는 6번이 남아 있어 직접 전달 검증은 통과하지 않았다. QA 종료 후 23:04 KST 새 워치 8번의 직접 업데이트 설치가 성공했고, 후속 조회에서 실제 버전 8번·직접 실행을 확인했다. 최신 8번의 전달 검증은 설치 확인 뒤 별도 수행한다. 새 인증서·기기 등록·기록 삭제·TestFlight 제출은 없다. [실제 QA 범위](internal-run-tracking-qa.md#건강-심박-직접-전달-구현과-개발-앱-8번).

## 2026-10-08~09: 건강 심박·권한 보완 내부 TestFlight 제출

사용자가 현재 구현으로 TestFlight 제출 후 작업을 마무리하고 미진한 부분은 다음에 이어가도록 요청했다. Swift 123개·Jest 310개·타입·설정·문서·아이폰/워치 빌드와 실제 심박 직접 전달을 확인한 소스를 커밋 `859320c`로 확정했다. 개인 `.claude/launch.json`과 임시 운동 실험 코드는 제외했다. GitHub 푸시는 자동 승인 검토가 저장소·브랜치로의 명시적인 코드 푸시 승인 부족을 이유로 거절했다. 원격 푸시·PR·머지는 수행하지 않고 로컬 확정 커밋의 깨끗한 배포 사본에서 진행한다. 원격 반영은 후속 작업이다.

- 빌드 35: [EAS 빌드](https://expo.dev/accounts/team-mechuri/projects/mechuri/builds/095ebce5-d771-42fa-b006-025338ba2441), `internal-tracking` 프로필·STORE 배포·소스 `859320c15aaa3ad4e4f8f25b279799f5697bd388`, 빌드 완료. 아이폰·워치 `1.0.0(35)` 일치·내부 플래그·실험 UI/운동 배경 모드 제외·깊은 서명 검증 확인. IPA SHA-256 `e0fe15c595070a446333e2b5b45ef378219bf001a97c2cbadfad975dd0b7e239`.
- [35번 EAS 제출](https://expo.dev/accounts/team-mechuri/projects/mechuri/submissions/df70dcdf-d93f-44ee-8ed1-b4d7f9fbe0d7)의 `FINISHED`를 확인했지만 Apple 내부 테스트 가능 상태는 아직 확인되지 않았다. Apple 공식 `altool` 사전 검증은 아이폰·워치의 `NSHealthUpdateUsageDescription` 누락(90683)을 보고했다. 직접 업로드 대안은 이 검증 실패로 실행하지 않았고 임시 Apple 키 파일은 제거했다.
- 기능과 권한 요청은 바꾸지 않고 건강 데이터 연동의 실제 용도·새 기록 쓰기/수정 비사용 설명을 두 번들 설정에 추가했다. 설정·문서·diff 검사를 통과하고 커밋 `adec8410f7e0a0cd3e34390c7ccb464ab19bb41d`로 확정했다.
- 빌드 36: [EAS 빌드](https://expo.dev/accounts/team-mechuri/projects/mechuri/builds/29b0df22-4994-4d08-b023-bb7743d99265), 같은 내부 프로필·소스 `adec841`, 2026-10-09 자동 제출 요청. [제출](https://expo.dev/accounts/team-mechuri/projects/mechuri/submissions/10dc9d27-ff9c-4d21-a921-eed502c21eda). 완료·Apple 처리 결과는 아래에 이어 기록한다. 외부 공개 링크·베타 그룹 배정·정식 심사 제출은 변경하지 않는다.

지역 개발 앱은 실험 UI 없는 9번 사본으로 아이폰 업데이트를 완료했다. 워치 9번 직접 업데이트는 다시 개발 연결 준비 시간 초과로 실패했다. 마지막 실제 워치 개발 설치 확인은 QA 8번이며 진행 중인 두 QA 기록은 모두 종료·저장됐다. TestFlight 배포에는 제품 원본만 포함한다.

### 최종 제출: 1.0.0(36)

빌드 36은 `FINISHED`이며 아이폰·워치 버전 `1.0.0(36)` 일치·내부 측정 플래그·두 건강 API 설명 키·실험 UI/운동 배경 모드 제외를 확인했다. 깊은 서명 검증도 통과했다. IPA SHA-256은 `ad2ec8d862570165a7473baea1b712472b273cc4ea84c305c39db5839ab28eb8`이다.

2026-10-09 Apple 공식 `altool` 검증의 `VERIFY SUCCEEDED with no errors`를 확인했다. 36번 EAS 자동 제출은 빌드 완료 뒤에도 `IN_QUEUE`·로그 0건이어서 같은 IPA의 직접 Apple 업로드로 전환했다. 원래 제출의 `CANCELED`를 확인한 뒤 업로드했으며 EAS 제출 완료로 기록하지 않는다. 00:31:58 KST `UPLOAD SUCCEEDED with no errors`, Delivery UUID `de2be86f-c180-47ca-9181-06ab4ed770fe`를 확인했다. 기존 EAS Apple API 키를 재사용했고 임시 키 파일은 제거했다.

마지막 App Store Connect 조회에는 새 36번이 아직 목록에 반영되지 않았다. Apple 업로드 완료와 내부 테스터 설치 가능 상태를 구분하며 `VALID / IN_BETA_TESTING`은 아직 확인되지 않았다. Apple 처리·목록 반영은 대기 중이다. 사용자 요청대로 추가 개선을 멈추고 제출 기록과 미진한 항목을 남긴다. 후속 확인은 이 빌드 번호로 이어간다.

마무리 전 후속 Apple 조회에서 빌드 `1.0.0(36)`의 `VALID / IN_BETA_TESTING`·미만료를 확인했다. 위 목록 반영 대기 상태는 이 확인으로 갱신한다. 등록된 내부 테스터는 TestFlight에서 업데이트할 수 있다. 외부 상태는 `READY_FOR_BETA_SUBMISSION`이며 이번 작업에서 외부 공개·베타 심사·공개 링크 설정은 변경하지 않았다.

## 2026-10-12: 정식 제출 준비용 하트 샘플 개발 앱

사용자가 하트를 선택하고 로컬 미러링 확인을 먼저 요청했다. 구현 소스는 `e790bc97907a5b1c474415f355569ccadca0dbb5`다. `phs00/feature/app-store-v1`을 로컬 심사 보관 브랜치로 사용하고, 실제 TF 업로드 때 최종 소스 커밋과 빌드 번호를 추가한다.

일반 설정으로 iOS 프로젝트를 재생성해 측정 플래그 `false`, 워치 앱 없음, 백그라운드 모드 `processing`만 있는 Debug 앱을 만들었다. Xcode 계정 자동 서명으로 기존 프로파일을 찾지 못해, 이미 등록된 아이폰을 포함하는 유효한 `Mechuri App Dev` 프로파일과 일치하는 기존 개발 인증서를 생성 Debug 대상에 명시했다. 새 인증서·프로파일 생성이나 기기 등록은 하지 않았다. 생성 프로젝트와 서명 자료는 커밋하지 않는다.

Debug 빌드와 `codesign --verify --deep --strict`가 통과했다. IPA 배포 빌드가 아닌 `1.0.0(1)` 개발 앱을 연결된 아이폰에 기존 앱 위로 설치했다. Metro는 `env -u RUNARY_INTERNAL_TRACKING node_modules/.bin/expo start --dev-client --lan --port 8081`로 실행하며 현재 LAN 주소는 `192.168.0.7:8081`이다. 앱 실행과 홈→샘플→배경 선택을 미러링에서 확인했다.

사용자 확인을 위해 현재 하트 샘플의 배경 선택을 열어 뒀다. 타입·문서·관련 회귀 41개가 통과했고 린트는 오류 0개·기존 경고 30개다. 영상 생성·기기 저장·초안 복구는 사용자 확인 전이다. TestFlight 업로드·공개 링크 변경·정식 심사 제출을 실행하지 않았다. 상세 내용은 [샘플 구현 노트](../product/features/sample-record-experience.md)에 있다.

## 2026-10-13: 새 공개 도메인과 아이콘 제출 빌드

회의 중 요청으로 새 공개 URL `https://runary.notion.site/privacy`와 최종 리뷰의 네이티브 보완을 일반 빌드에 반영했다. [PR #111](https://github.com/everyware-ie/run-mechuri/pull/111)에서 도메인·CI 초기화 검사·공개 문서 개정과 아이콘을 함께 정리한다. 사용자 회의 안건과 개인 launch 파일은 포함하지 않았다.

### 아이콘 변경 전: 1.0.0(38)

- 소스: `2eda0635db3001bdb96a076b5aff2657dae24518`
- [EAS 빌드](https://expo.dev/accounts/team-mechuri/projects/mechuri/builds/3e8481ac-0e46-4dae-bc35-f9465cff45e9): `FINISHED`, production/STORE, 6분 56초
- IPA SHA-256: `9b924dc91988b6b03543b05fd4496d57aef15eb2562486cb11c0a4572f7f60e8`
- Apple Delivery UUID: `323268fb-d00c-4929-8ad9-4e953e602002`
- Apple 사전 검증·업로드 성공, `VALID / IN_BETA_TESTING` 확인. 임시 키 파일은 제거했다.

### 새 아이콘 최종 후보: 1.0.0(39)

- 소스: `fbb07ad7c5fa6bb76d75e04d10a7cccc49f459ff`
- [EAS 빌드](https://expo.dev/accounts/team-mechuri/projects/mechuri/builds/37019a4c-ab91-4b1d-a8d5-591a934bb09f): `FINISHED`, production/STORE, 7분 32초
- IPA SHA-256: `79c7dbef89f887fd68b768f98f1c1802965015a748a23859c0c7391118ffe70f`
- 제공된 `r-mark 4.png`가 원본과 동일하게 소스에 포함되어 있고, 배포 Assets.car에는 1024×1024 불투명 아이콘이 있다. 실제 배포 아이콘도 시각적으로 확인했다.
- 새 개인정보 URL·하트 샘플·백업 제외 코드·내부 측정 false·워치 앱 없음·processing 모드·production 채널·12개 개인정보 매니페스트와 서명을 확인했다.

39번의 Apple 사전 검증과 업로드가 오류 없이 통과했다. 업로드 완료는 21:19 KST이고 Delivery UUID는 `6c17a0da-7bee-4967-a6d0-c81bd9d08abf`다. 임시 제출 키 파일은 사용 후 제거했다. 21:26 KST 조회에서 `VALID / IN_BETA_TESTING`, 미만료 상태를 확인했다. 내부 테스터는 업데이트할 수 있다. 외부 상태는 `READY_FOR_BETA_SUBMISSION`이며 공개 그룹·링크는 변경하지 않았다.

38번과 제품 파일을 비교하면 아이콘만 다르며, 사용자가 38번에서 샘플 영상 생성·사진 앱 저장·재실행 후 다시 편집이 정상이라고 확인했다. iPad는 Release 빌드·설치·프로세스 실행까지만 확인했고 화면 조작 검증은 연결 지연으로 완료하지 못했다. 정확한 소스는 `runary-appstore-1.0.0-39` 태그로 보존한다.

세부 기록과 심사 메모는 [제출 준비 기록](app-store-release-2026-10-13.md)과 [심사 메모 초안](app-store-review-notes.md)에 있다. 이 등록과 정식 심사 요청을 구분하며 최종 제출 빌드는 39번으로 선택한다.

## 2026-10-13: 최종 리뷰의 네이티브 보완

앱 보관 영상의 백업 제외와 내부 워치 권한 안내를 수정했다. 일반 iOS 무서명 Debug 빌드와 파일 보존·제외 속성 검사를 통과했다. [최종 검토](app-store-final-review-2026-10-13.md)에 제출 전 남은 작업을 기록했다.

네이티브 수정은 37번에 포함되지 않는다. 이 변경을 정식 제출하려면 새 `production` 빌드를 만들고 확인해야 한다. 37번을 새 수정의 배포 완료로 기록하지 않으며 기존 정확한 소스 태그는 보존한다. 이번 리뷰에서는 새 TestFlight 업로드나 정식 심사 요청을 하지 않았다.

작업은 [PR #110](https://github.com/everyware-ie/run-mechuri/pull/110)으로 정리했다. 샘플·실제 기록 동시 선택 보완과 322개 회귀 검사도 포함한다. 반려 대응용 `phs00/feature/app-store-v1` 브랜치와 정확한 37번 태그를 원격에 보관했다.

## 2026-10-12: 정식 심사 준비용 하트 샘플 TestFlight 빌드 37

문서 정리 후 사용자가 정식 심사 준비용 빌드를 TestFlight에 등록하도록 요청했다. 로컬 심사 보관 브랜치의 확정 소스를 별도 깨끗한 체크아웃으로 복사하고 기존 잠금 파일로 의존성을 설치했다. 개인 `.claude/launch.json`과 개발 앱의 생성 iOS 프로젝트는 배포에 포함하지 않았다.

| 항목 | 값 |
|---|---|
| 버전과 빌드 | `1.0.0(37)` |
| 소스 | `29caba1770f066ae778f2493e439fe7251a818a0` |
| 로컬 심사 보관 브랜치 | `phs00/feature/app-store-v1` |
| 프로필과 채널 | `production` |
| [EAS 빌드](https://expo.dev/accounts/team-mechuri/projects/mechuri/builds/145421fb-23b6-46ea-ada6-6c8b562c3ba3) | `FINISHED` |
| Apple Delivery UUID | `f88f615b-85ee-4267-a06b-c89680e12c32` |
| IPA SHA-256 | `74453448cfb2e07f114e006d3afa1e0abea1df27fc2c1fe23ca9662806e2179e` |

### 확인

타입 검사와 전체 Jest 43개 묶음의 320개 테스트가 통과했다. 린트는 오류 0개와 기존 경고 30개다. 생성 iOS 프로젝트를 준비한 뒤 일반/내부 설정과 워치 타깃 생성 검사도 통과했다. 문서 검사와 공백 검사도 수행했다.

배포 IPA에서 하트 샘플 표식, `RunaryInternalTracking=false`, `processing` 배경 모드, 워치 앱 없음, `production` 업데이트 채널과 `1.0.0(37)` 일치를 확인했다. 개인정보 매니페스트 12개와 선언된 Required Reason API 사유가 있으며, iPhone 기기군이다. 이것만으로 App Privacy 설문이나 정식 심사 준비 전체가 완료됐다고 간주하지 않는다.

배포 서명의 깊은 검증이 통과했다. App Store 배포 프로파일과 Mach-O 서명에 포함된 XML 권한에서 팀 `BT2KSYYPDF`, HealthKit 권한과 `get-task-allow=false`를 확인했다. 로컬 `codesign`의 권한 출력에서는 경고가 나와 출력만으로 판단하지 않고 실제 서명 영역을 읽었다. Apple 사전 검증도 오류 없이 통과했다.

### 업로드

기존 Apple API 자격을 재사용해 Xcode `altool`로 사전 검증과 직접 업로드를 수행했다. `VERIFY SUCCEEDED with no errors`와 `UPLOAD SUCCEEDED with no errors`를 확인했다. 임시 Apple 키 파일은 사용 후 삭제됐다. EAS Submit 요청을 별도로 만들지 않았으며, 중복 업로드도 하지 않았다.

2026-10-12 Apple 조회에서 `1.0.0(37)`의 `VALID / IN_BETA_TESTING`, 미만료 상태와 비면제 암호화 미사용을 확인했다. 등록된 내부 테스터는 TestFlight에서 업데이트할 수 있다. 외부 상태는 `READY_FOR_BETA_SUBMISSION`이다.

외부 공개 그룹과 공개 초대 링크, 정식 심사 요청은 변경하지 않았다. [팀 카톡 공유 문구](testflight-37-team-message.md)는 작성만 했으며 직접 발송하지 않았다.


## 2026-10-19: 잠금화면 현황 개발 앱 실기기 설치

`codex/feature/run-live-activity`의 구현 커밋 `87f4509`에서 내부 개발 앱 `1.0.0(1)`을 빌드해 iPhone 11 Pro에 업데이트 설치했다. 아이폰·워치·Live Activity 확장의 전체 iphoneos Debug 빌드와 `codesign --verify --deep --strict`를 통과했다. 동봉한 세 타깃의 버전은 모두 `1.0.0(1)`이며, 아이폰의 실제 앱 조회에서도 설치 버전 1번을 확인했다.

기존 개발 인증서와 등록된 아이폰·워치를 사용했다. Xcode 계정 로그인이 없어 자동 서명은 실패했고, 사용자의 명시적 승인으로 기존 팀 API 키를 일시 재사용해 아이폰·잠금화면 확장의 개발 프로파일을 준비했다. 워치는 기존 `Runary Watch Development QA 2026-10-07` 프로파일을 재사용했다. 잠금화면 확장의 앱 식별자를 등록했으며 새 인증서나 개발 기기는 등록하지 않았다. API 개인키의 임시 사본은 프로파일 준비 후 삭제했다. 생성 iOS 프로젝트의 수동 서명 설정과 프로파일은 저장소에 넣지 않는다.

Metro는 `RUNARY_INTERNAL_TRACKING=1 node_modules/.bin/expo start --dev-client --lan --port 8081`로 실행했다. 이번 LAN 주소는 `192.168.0.27:8081`이며 서버 응답과 iOS 번들 생성을 확인했다. 미러링에서 개발 앱의 홈과 보관함 25개 유지, `frontend://internal-run`의 러닝 준비 화면 진입을 확인했다. 러닝은 시작하지 않았다.

워치 앱 동봉·서명은 확인했지만 실제 워치의 업데이트 반영과 잠금화면 카드 생성·일시정지·즉시 재개·종료 저장은 별도 실기기 확인이 남아 있다. TestFlight 업로드는 하지 않았다.

## 2026-10-19: 아이폰 러닝 시작 버튼 간소화

같은 개발 브랜치에서 아이폰의 시작을 시간 즉시 측정으로 변경했다. 기존 DerivedData와 개발 프로파일을 재사용해 `1.0.0(1)`의 아이폰·워치·잠금화면 확장 전체 Debug 빌드와 `codesign --verify --deep --strict`를 통과했다. 서명 검증은 시스템 키체인에 접근 가능한 환경에서 수행했다. API 키를 다시 가져오거나 기기를 추가 등록하지 않았다.

CoreDevice로 업데이트를 전송하던 중 연결 중단(3002 / IXRemoteErrorDomain 6)으로 실패했고 기기 목록에서도 아이폰이 `unavailable`로 표시됐다. 미러링의 연결 중단도 확인해 사용자에게 기기 연결을 요청했다. 당시에는 설치 완료와 앱 화면 확인을 보류했다. 이후 사용자가 아이폰을 재연결한 뒤 앱 조회에서 개발 앱 `1.0.0(1)`을 확인했다. 새 네이티브 `startImmediately`에 연결되는 시작 버튼이 실제 표시되고, 한 번 누르면 준비 없이 측정 화면으로 전환됐다. 12초 화면에서 실제 위치와 거리 0.00km를 확인했고 26초에 종료·저장했다. 초기 전송 오류만으로 아이폰 앱 반영 실패를 확정하지 않으며 실제 설치 상태와 기능 실행 결과로 보완한다. 워치 실제 업데이트 반영과 야외 정확도는 확인하지 않았다. TestFlight 업로드는 하지 않았다.

## 2026-10-19: 시작 전 GPS 위치 표시 갱신

`codex/feature/run-live-activity`에서 기존 개발 앱 `1.0.0(1)`과 8081 Metro를 그대로 사용했다. 시작 전 현재 위치 표시는 기존 네이티브 `prepare`·`mapSnapshot` API를 재사용하는 JavaScript 변경으로 반영했다. 새 네이티브 빌드나 재설치, TestFlight 업로드는 수행하지 않았다.

미러링에서 개발 메뉴의 Reload로 갱신한 뒤 시작 전 실제 위치 표시와 앱 복귀 시 재연결을 확인했다. 러닝은 시작하지 않았으며 GPS가 연결되는 동안에도 시작 버튼은 활성 상태다.

## 2026-10-19: 자체 측정 기록 편집 연결 설치

`codex/feature/runary-record-editing`에서 기존 내부 개발 앱 `1.0.0(1)`에 자체 기록 선택과 경로 구간 렌더링을 추가했다. 새 Swift 소스 반영을 위해 `LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8 pod install`을 실행하고 기존 DerivedData·개발 프로파일로 아이폰·워치·위젯 전체 iphoneos Debug 빌드를 완료했다. `codesign --verify --deep --strict`를 통과한 앱을 CoreDevice로 iPhone 11 Pro에 업데이트 설치했다. API 키나 새 기기 등록은 사용하지 않았다.

8081 Metro에 연결한 미러링에서 실제 Runary 5.41km 기록 선택, 경로 편집, 영상 생성·사진 저장, 보관함에서 다시 편집을 확인했다. 워치 실제 업데이트 반영은 확인하지 않았으며 자체 기록 선택은 아이폰에서 검증했다. TestFlight 제출과 PR 머지는 수행하지 않았다. 자세한 결과는 [구현 노트](../product/features/runary-record-editing.md)에 둔다.


## 2026-10-26: 건강 저장 개발 앱 설치와 QA

`codex/feature/watch-workout-integration`의 아이폰·워치·잠금화면 확장을 기존 개발 인증서와 프로파일로 빌드했다. iphoneos Debug 빌드와 깊은 서명 검증을 통과한 `1.0.0(1)`을 iPhone 11 Pro에 업데이트 설치했다. 새 기기 등록이나 인증서 생성, API 키 재사용은 하지 않았다.

LAN 8081 개발 서버에서 자체 측정 후 건강 저장을 검증했다. Apple 건강 원본에 출처 Runary로 저장됐고 피트니스에도 29초 운동이 표시됐다.워치 앱은 동봉됐지만 직접 설치는 연결 시간 초과로 확인하지 못했다. TestFlight는 제출하지 않았다. [실기기 결과와 남은 확인](../product/features/watch-workout-integration.md#실기기-결과)을 참고한다.


같은 날 21:22에는 워치 개발 서비스 연결이 가능해져 최신 `RunaryWatch.app`을 직접 업데이트했다. 실제 설치 조회에서 `1.0.0(1)`과 실행 성공을 확인했다. 이후 제자리 심박 수신과 Runary 내부 저장은 통과했지만 건강 운동의 심박 연결은 권한 오류로 실패했다. [추가 QA](../product/features/watch-workout-integration.md#2124-심박-실기기-추가-검증)를 참고한다.


같은 날 21:35 심박 연결 권한을 수정한 개발 앱 1번을 재설치했다. 기존 서명으로 빌드와 깊은 서명 검증을 통과했으며 이전 QA 기록에서 심박수 쓰기 요청 화면을 확인했다. 권한 승인 후 저장 완료 검증은 대기 중이다. TestFlight에는 제출하지 않았다.


21:40 권한 승인 후 기존 72초 QA 기록의 심박 샘플 13개 연결에 성공했다. 기존 운동 UUID를 유지하고 건강 저장 완료 상태를 확인했다. 수정 빌드는 개발 앱에만 적용됐으며 TestFlight 배포는 없다.


## 2026-10-26: 워치 운동과 건강 저장 내부 빌드 44

사용자가 추가 전체 코드 리뷰 대신 지금까지의 QA를 근거로 새 TestFlight 제출을 요청했다. 기능 브랜치의 커밋 `64f5f6ce2ccd1e116f1aa5caffb1614003474ecc`를 깨끗한 체크아웃으로 복사해 제출했다. 개인 설정과 생성된 개발 iOS 프로젝트는 제외했다. 제출 때는 main에 머지하지 않았고, 2026-10-27 사용자 요청으로 PR을 만들어 머지했다.

- 버전: `1.0.0(44)`, 프로필과 채널: `internal-tracking`.
- [EAS 빌드](https://expo.dev/accounts/team-mechuri/projects/mechuri/builds/8a43e85c-1a25-497f-bbca-dc706eeb05e9): `FINISHED`.
- [자동 제출](https://expo.dev/accounts/team-mechuri/projects/mechuri/submissions/e4b4c550-efe7-4aeb-bda7-c686d5265857): `FINISHED`, Apple 업로드 완료.

기존 아이폰·워치·잠금화면 배포 인증서와 프로파일을 재사용했다. 타입 검사, 린트 오류 0개(기존 경고 30개), 공개/내부 설정과 확장 생성 검사, 문서 검사를 통과했다. 실기기에서 워치 심박 수신과 기존 운동에 심박 13개 연결, 건강 저장 완료 및 운동 중복 없음을 확인했다. 전체 코드 리뷰를 완료했다고 간주하지 않는다. 평균 심박 표시 차이, 워치 화면 자동 복귀와 건강 경로 구간 표시는 남은 검증이다.

배포 IPA의 아이폰·워치·잠금화면 확장 버전이 모두 44번이며, 내부 측정과 Live Activity 설정 및 깊은 서명 검증을 통과했다. IPA SHA-256은 `a9758e41b8de3fd191ee16244090811be910a311f581cb1f1f978006eade0630`이다. Apple 업로드 시각은 2026-10-26 21:56 KST다. 업로드 직후 조회에는 44번이 아직 나타나지 않았다. 2026-10-27 `eas submit:status` 조회에서 `VALID / IN_BETA_TESTING`, 미만료를 확인했다. 등록된 내부 테스터는 TestFlight에서 받을 수 있다. 외부 상태는 `READY_FOR_BETA_SUBMISSION`이며 공개 링크·외부 그룹에는 배정하지 않았다.


## 2026-11-02: 시안 기반 측정 UI 개발 앱 설치

PR 128·130 머지 후 `codex/feature/tracking-screen-refinement`에서 측정 UI를 개선했다. 새 건강 기록 캐시 Swift 파일을 반영하기 위해 기존 iOS 프로젝트에서 `LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8 pod install`을 실행했다. 기존 인증서와 프로파일로 아이폰·워치·잠금화면 전체 Debug 빌드와 깊은 서명 검증을 통과했다.

최종 `1.0.0(1)` 개발 앱을 iPhone 11 Pro에 업데이트 설치했다. LAN 개발 서버는 192.168.0.7:8081이다. Mac 잠금 해제 후 미러링에서 준비·연결 시트·시작·일시정지·재개·종료 취소·저장과 기존 5.41km 기록의 심박 그래프·영상 제작 진입을 확인했다. 새 QA 기록은 39초·0km이며 기존 43건의 파일은 변경되지 않았다. 워치 직접 설치와 실물 화면 확인은 연결이 끊겨 남아 있다. 새 TestFlight 제출은 없다. [구현 노트](../product/features/tracking-screen-refinement.md)의 최종 검증 범위를 참고한다.

### 같은 날 후속: 동봉 워치 업데이트용 로컬 개발 빌드 45

워치 재시동 뒤에도 CoreDevice 직접 설치가 연결 시간 초과로 실패했다. 기능 소스는 유지하고 생성된 iOS 프로젝트의 세 `Info.plist` 빌드 번호를 임시로 45로 맞췄다. 기존 빌드 명령에 `CURRENT_PROJECT_VERSION=45`를 추가해 아이폰·워치·잠금화면을 함께 빌드했으며, 작업 후 생성 프로젝트의 원본 번호를 복원했다. 전체 Debug 빌드·깊은 서명 검증을 통과한 `1.0.0(45)`를 아이폰에 업데이트 설치했다. 새 인증서·프로파일·기기 등록은 사용하지 않았다.

아이폰 동봉 앱으로 워치 업데이트가 반영됐다. 실제 QA 로그의 `build:45,sync:4` 응답과 사용자의 새 첫 화면 확인으로 검증했다. 워치 측정 첫 페이지 배치·심박 표시, 워치 일시정지의 아이폰 반영과 아이폰 재개 후 워치 측정 중·심박 재수신, 3:01 기록의 심박 35건 저장을 확인했다. 기존 기록은 유지됐고 두 QA 러닝도 모두 종료했다. Mac의 직접 워치 개발 연결과 OS 자동 화면 복귀를 검증한 결과는 아니다.

45번은 이번 로컬 개발 앱 번호다. EAS나 TestFlight에 새 빌드를 제출하지 않았다. 빌드 로그는 `/private/tmp/runary-watch-companion-refresh-build.log`, 최종 QA 사본은 `/private/tmp/runary-watch-ui-complete-20261102`에 있다. [검증 범위](../product/features/tracking-screen-refinement.md#워치-업데이트와-실기기-검증-완료)를 참고한다.

### 같은 날 코드 리뷰 수정: 로컬 개발 빌드 46

워치 제어 유지, 종료 확인의 기록 ID 검증과 심박 그래프 시간축을 수정했다. 같은 방식으로 세 타깃의 로컬 빌드 번호를 46으로 맞춰 전체 Debug 빌드·깊은 서명 검증을 완료했다. 생성 프로젝트의 번호는 원래 값으로 복원했다. 새 서명 자산 없이 아이폰에 `1.0.0(46)`을 업데이트 설치했다.

기존 46건의 기록 파일은 보존됐으며, 아이폰에서 7초 QA 러닝의 종료 취소와 저장을 확인했다. Jest 381개와 Swift 184개, 타입 검사를 통과했고 린트 오류는 없다. 워치는 동봉 빌드했으며 권한 오류 상태의 새 상단 버튼 배치는 실기기에서 재현하지 않았다. TestFlight 제출과 main 머지는 하지 않았다. 빌드 로그는 `/private/tmp/runary-review-build46.log`다. [리뷰 결과](../product/features/tracking-screen-refinement.md#코드-리뷰와-수정)를 참고한다.
