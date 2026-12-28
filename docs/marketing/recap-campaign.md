---
title: 리캡 홍보 캠페인
product: running
type: marketing
status: draft
updated: 2026-12-28
---

# 리캡 홍보 캠페인

2026 러닝 리캡(앱 1.2.0)을 팀 계정에서 홍보할 때 쓰는 링크와 게시 문구, 결과를 모은다.\
리캡 홍보로 몇 명이 들어왔는지 채널별로 보는 것이 목적이다. 리캡의 주 지표는 캠페인 링크로 들어온 첫 다운로드 수다([리캡 PRD](../specs/prd/2026-running-recap.md) "무엇을 확인하면 다음 단계로 가나").

## 캠페인 링크

채널마다 `ct=`를 다르게 붙여서 App Store Connect에서 따로 집계한다.

| 채널 | `ct` | 링크 | 어디에 붙이나 |
|---|---|---|---|
| Instagram | `recap-instagram` | https://apps.apple.com/app/apple-store/id6807295594?pt=129347866&ct=recap-instagram&mt=8 | 프로필 링크, 스토리 링크 스티커 |
| Threads | `recap-thread` | https://apps.apple.com/app/apple-store/id6807295594?pt=129347866&ct=recap-thread&mt=8 | 게시물 본문 또는 첫 댓글 |
| 앱 안 공유 문구 | `recap2026` | `frontend/src/lib/recap-format.ts`의 `RECAP_STORE_URL` | 사용자가 리캡을 공유할 때 본문에 자동으로 붙는다 |

앞의 둘은 팀이 직접 올리는 홍보용이다. 세 번째는 사용자가 자기 리캡을 공유하면서 퍼지는 링크라서, 팀 홍보와 사용자 공유를 나눠 볼 수 있다.\
Instagram은 게시물 본문의 링크를 누를 수 없다. 게시물에는 "프로필 링크"라고 적고, 스토리에는 링크 스티커를 붙인다.

## 결과 보기

App Store Connect → 앱 분석 → 캠페인에서 `ct` 값별로 노출, 제품 페이지 조회, 다운로드를 본다.\
캠페인 수치는 시작 후 24시간이 지나야 보이고, 선택한 기간에 5 미만인 지표는 표시되지 않는다. [Apple 캠페인 링크 도움말](https://developer.apple.com/help/app-store-connect/view-app-analytics/manage-campaigns)

캠페인 다운로드와 리캡 생성은 사용자 단위로 이어지지 않는다. 같은 기간의 서버 신규 리캡 생성 수를 옆에 적어 나란히 본다.\
읽는 방법과 주의할 점은 [App Store 분석 수치 모으기](app-store/analytics/README.md)와 같다. 회의 안건을 쓰기 전에 그 문서와 함께 갱신한다.

| 수집일 | 기간 | `ct` | 노출 | 페이지 조회 | 첫 다운로드 | 같은 기간 신규 리캡 생성 |
|---|---|---|---|---|---|---|
| | | `recap-instagram` | | | | |
| | | `recap-thread` | | | | |
| | | `recap2026` | | | | |

## 게시 문구 초안

1.2.0이 App Store에 나온 뒤에 올린다. 게시일은 [확인 필요].\
이미지는 팀원이 실제로 만든 리캡 카드를 쓴다. 카드 1(올해 얼마나 달렸나)이나 카드 7(한 장 요약)이 숫자가 한눈에 들어온다.

### Threads

팀 계정의 평소 말투(반말, 질문형)에 맞췄다.

> 2026년 러닝 결산 만들어 봤는데 생각보다 많이 뛰었더라 ㅋㅋ
> 애플 건강에 달리기 기록만 있으면 바로 만들어져. 새로 측정 안 해도 됨
> 다들 올해 몇 km 뛰었어?

첫 댓글:

> 내 리캡 만들기 👉 https://apps.apple.com/app/apple-store/id6807295594?pt=129347866&ct=recap-thread&mt=8

본문에 링크를 넣지 않고 첫 댓글로 뺀 것은 본문을 질문으로 끝내서 댓글을 받기 위해서다. 링크가 본문에 있는 편이 낫다고 보면 마지막 줄 아래에 붙인다.

### Instagram 게시물

> 2026년, 몇 km 달렸는지 기억나요?
> Apple 건강에 저장된 달리기로 한 해를 카드 7장으로 돌아봐요.
> 가장 멀리 달린 날의 경로 그림도 같이 남겨요.
>
> 내 리캡 만들기는 프로필 링크에서 🏃
>
> #러닝 #러닝기록 #연말결산 #러너리 #Runary

### Instagram 스토리

카드 이미지를 올리고 링크 스티커에 Instagram 캠페인 링크를 넣는다. 스티커 문구는 "내 리캡 만들기"로 앱 안 공유 문구와 맞춘다.
