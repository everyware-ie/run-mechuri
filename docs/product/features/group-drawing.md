# 합동 그리기

- FRD: [합동 그리기](../../specs/frd/group-drawing.md)
- PRD: [합동 그리기 PRD](../../specs/prd/group-drawing.md)
- 결정: [11/20 크루 보류와 로그인 필수](../../decisions/2026-11-20-crew-hold-login-required.md)
- 구현 상태: 서버와 앱 화면을 구현했다(2026-11-30). 영상 파일(mp4) 합성은 남았다. 2026-11-30 지응이 FRD를 읽고 `approved`로 올렸고 구현 계획(서버, 앱 화면, 영상 합성 순서)을 확인했다. 서버 테스트와 앱 단위 테스트 통과, 실기기·시뮬레이터 확인 대기. 금요일(12/4)까지 로컬 서버로 시연한다

## 코드 구조

| 파일 | 역할 |
|---|---|
| `backend/.../drawing/DrawingService.java` | 판·칸 규칙을 모두 판단한다. 참여, 이번 주 기록만, 한 사람 한 칸, 다 차면 잠금, 마감, 사진 저장, 신고·숨기기, 탈퇴 시 삭제, 마감 30일 뒤 삭제 |
| `backend/.../drawing/DrawingController.java` | `/boards` 아래 API. 오류는 `{"error": 코드}`로 준다 |
| `backend/.../drawing/DrawingCleanup.java` | 탈퇴(`AccountController`)가 부르는 입구와 매일 04:30(KST) 정리 작업 |
| `frontend/src/lib/drawing.ts` | 서버 호출, 주 계산, 칸 위치, 보일 부분, 경로 줄이기와 그리기. 화면과 무관한 순수 함수 |
| `frontend/src/components/drawing-board.tsx` | 배치대로 네 칸을 그린다. 판 화면과 영상 미리보기가 함께 쓴다 |
| `frontend/src/components/drawing-entry.tsx` | 보관함 첫 화면의 `함께 그리기` 카드 |
| `frontend/src/app/drawing/` | `new`(만들기), `[id]`(판), `pick`(칸 채우기), `invite/[id]`(참여), `video`(영상 미리보기) |

## 정한 것

- 서버는 기존 `account` 패키지의 인증을 쓰고 새 패키지로만 추가했다. 기존 파일은 `AccountRepository`를 `public`으로, `AccountController`가 탈퇴 때 칸을 지우도록만 고쳤다
- 판 기준 시각은 서버의 한국 시간(일요일 시작, 토요일 24:00 마감)이다
- 사진은 서버 로컬 디스크(`app.photo-dir`, 기본 `./data/photos`)에 저장한다. 배포 위치가 정해지면 저장소를 바꾼다
- 초대 링크는 판 ID(UUID)다. 판을 보려면 참여해야 하고, 참여하지 않은 사람은 미리보기만 본다
- 숨기기는 칸 번호로 한다. 다른 사람의 계정 번호를 앱에 내려 주지 않기 위해서다
- 칸 배경은 기본 이미지 `default-1~6`(앱의 기본 이미지 6장 순서)과 `photo`다
- 서버로 올리는 경로는 400점으로 줄인다. 사진은 긴 변 1600px JPEG로 줄여 올린다
- 사진 보일 부분은 9:16 틀을 덮게 맞춘 사진에서 칸 크기만큼의 창을 중심점에 대고, 사진 밖으로 나가지 않게 멈춘다

## 어긋남 기록

- **초대 링크 스킴.** 앱 스킴이 `frontend`라서 링크가 `frontend://drawing/invite/<id>`다. 앱이 없는 사람이 열면 아무 일도 없다. FRD §3이 이 처리를 첫 버전에서 뺐다. 스킴 이름을 `runary`로 바꾸는 것은 네이티브 설정 변경이라 팀과 정한다
- **영상 파일.** FRD §9는 각자 폰에서 영상을 만든다고 정했다. 지금 `video` 화면은 네 경로가 같이 그려지는 미리보기까지이고, mp4 합성과 스토리 공유는 `route-renderer`(Swift) 작업이 필요해 남겼다
- **문의 연락처.** FRD §10이 연락처를 팀 확정 전으로 뒀다. 코드는 자리표시 주소(`contact@example.com`)를 쓴다. 심사에 내기 전에 반드시 바꿔야 한다
- **신고 시트.** 시안은 하단 시트인데 첫 버전은 시스템 알림 창(Alert)으로 사유를 고른다

- **가로 4열을 뺐다.** 2026-11-30 지응이 시뮬레이터에서 보고 "별로"라고 판단해 뺐다. 배치는 2×2와 세로 4행 둘이다. FRD §2 만들기에서 같은 PR로 고쳤다

## 확인하지 못한 것

- 이 PC에 `expo-secure-store`가 설치되지 않아 `account` 관련 테스트 3개가 실행되지 않는다(기존 문제). 합동 그리기 단위 테스트는 통과한다
- 시뮬레이터·실기기에서 화면을 확인하지 못했다. 사진 보일 부분이 칸에 맞게 잘리는지는 직접 봐야 한다

## 확인할 항목

[FRD 11절 확인할 항목](../../specs/frd/group-drawing.md)을 따른다.
