# 합동 그리기

- FRD: [합동 그리기](../../specs/frd/group-drawing.md)
- PRD: [합동 그리기 PRD](../../specs/prd/group-drawing.md)
- 결정: [11/20 크루 보류와 로그인 필수](../../decisions/2026-11-20-crew-hold-login-required.md)
- 구현 상태: 착수(2026-11-30). 2026-11-30 지응이 FRD를 읽고 `approved`로 올렸고 구현 계획(서버, 앱 화면, 영상 합성 순서)을 확인했다. 금요일(12/4)까지 로컬 서버와 시뮬레이터로 시연한다

## 구현 순서

| 단계 | 내용 | 위치 |
|---|---|---|
| 1 | 서버: 판, 칸, 사진 저장, 마감, 신고·숨기기 | `backend/src/main/java/com/mechuri/runary/drawing/` |
| 2 | 앱: 보관함 카드, 만들기, 판 화면, 칸 채우기, 신고 시트 | `frontend/src/` |
| 3 | 앱: 영상 합성 | `frontend/src/` 및 `frontend/modules/` |

## 정한 것

- 서버는 기존 `account` 패키지의 인증을 쓰고 새 패키지로만 추가한다. `SecurityConfig`와 `application.properties`는 최소한으로 고친다
- 판 기준 시각은 서버의 한국 시간(일요일 시작, 토요일 24:00 마감)이다
- 사진은 서버 로컬 디스크에 저장한다. 배포 위치가 정해지면 저장소를 바꾼다

## 어긋남 기록

아직 없다.

## 확인할 항목

[FRD 11절 확인할 항목](../../specs/frd/group-drawing.md)을 따른다.
