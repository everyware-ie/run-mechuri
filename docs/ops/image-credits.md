---
title: 외부 이미지 출처와 라이선스
product: running
type: ops
status: draft
updated: 2026-12-07
---

# 외부 이미지 출처와 라이선스

앱에 넣은 외부 사진의 출처와 라이선스를 모아 둔다. 사진을 넣거나 바꾸면 이 문서를 같은 PR에서 고친다.

앱의 다른 기본 배경 이미지(`frontend/assets/backgrounds/`)는 코드로 생성한 것이라 외부 출처가 없다([배경 이미지 구현 노트](../product/features/background-images.md)).

## 합동 그리기 기본 배경 6장

합동 그리기 칸의 기본 배경이다([합동 그리기 FRD §5 칸 올리기](../specs/frd/group-drawing.md)). 2026-11-30에 지응이 정했다.
파일은 `frontend/assets/drawing-backgrounds/`에 있고, 코드는 `frontend/src/constants/drawing-backgrounds.ts`다.

| 번호 | 이름 | 사진 | 작가 | Unsplash 원본 | 위키미디어 커먼즈 |
|---|---|---|---|---|---|
| default-1 | 트랙 라인 | 800 meter line | Tirza van Dijk | [TEYrLTKKMSg](https://unsplash.com/photos/TEYrLTKKMSg) | [파일](https://commons.wikimedia.org/wiki/File:800_meter_line_(Unsplash).jpg) |
| default-2 | 트랙 레인 | Berlin, Deutschland | Marvin Ronsdorf | [sX9_SHIqH4w](https://unsplash.com/photos/sX9_SHIqH4w) | [파일](https://commons.wikimedia.org/wiki/File:Berlin,_Deutschland_(Unsplash_sX9_SHIqH4w).jpg) |
| default-3 | 스프린트 | Tim Gouw 2016-03-14 | Tim Gouw | [-gjHizUfFlM](https://unsplash.com/photos/-gjHizUfFlM) | [파일](https://commons.wikimedia.org/wiki/File:Tim_Gouw_2016-03-14_(Unsplash).jpg) |
| default-4 | 새벽 들길 | Sunrises In The Country | Michał Gałężewski | [fYjK42M98hI](https://unsplash.com/photos/fYjK42M98hI) | [파일](https://commons.wikimedia.org/wiki/File:Sunrises_In_The_Country_(Unsplash).jpg) |
| default-5 | 호수 안개 | Mist over the lake shore | John Salzarulo | [aQbSuHtYRhQ](https://unsplash.com/photos/aQbSuHtYRhQ) | [파일](https://commons.wikimedia.org/wiki/File:Mist_over_the_lake_shore_(Unsplash).jpg) |
| default-6 | 해 질 녘 도로 | Roads to Wonder | Joseph Yates | [wd7KyGFqLhA](https://unsplash.com/photos/wd7KyGFqLhA) | [파일](https://commons.wikimedia.org/wiki/File:Roads_to_Wonder_(Unsplash).jpg) |

**어떻게 받았나.** 위키미디어 커먼즈에서 검색해 2026-11-30에 받았다. 커먼즈 API가 돌려준 6장의 라이선스는 모두 `CC0`([Creative Commons Zero](https://creativecommons.org/publicdomain/zero/1.0/))이고, 파일 설명에 Unsplash 원본 주소가 적혀 있다.

**가공한 것.** 장변 2600px로 받은 원본에서 세로 4행 칸 비율(9:4, 1080×480)로 잘랐다. 2×2용 세로 컷(1080×1920)도 만들었지만 2×2를 뺀 2026-12-07에 지웠다. 색과 내용은 바꾸지 않았고 자르고 줄이기만 했다.
앱에서는 그 위에 어두운 막(`rgba(11,13,16,0.38)`)을 깔아 글자가 읽히게 한다.

## 합동 그리기 이름 옆 아이콘

칸의 이름 옆에 쓰는 뛰는 사람 아이콘은 Google Material Icons의 `directions_run`이다. 라이선스는 [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0)이고 [Material Icons 저장소](https://github.com/google/material-design-icons)에서 공개한다. 경로 데이터는 `frontend/src/components/drawing-board.tsx`에 들어 있다. 2026-12-07에 지응이 고른 시안(주황 원 안의 흰 아이콘)이다. Apache 2.0은 사용과 수정, 배포를 허용하지만 라이선스 사본과 고지를 따르라고 한다. 앱에 라이선스 고지를 넣는 방법은 정하지 않았다 `[확인 필요]`. 아이콘 경로 데이터를 직접 옮겨 적었고 원본과 글자 단위로 대조하지는 못했다.

## 사용해도 되는 근거

커먼즈 표기와 Unsplash 약관, 두 가지를 봤다.

**1. 커먼즈의 CC0 표기.** 6장 모두 커먼즈 파일 페이지가 `CC0`로 표시한다. CC0는 저작권을 포기한 것이라 상업적 이용, 수정, 재배포에 제한이 없고 출처 표시도 요구하지 않는다.

**2. Unsplash 라이선스.** 2026-11-30에 [Unsplash 라이선스 페이지](https://unsplash.com/license)를 열어 확인했다. 허용하는 것은 "All images can be downloaded and used for free", "Commercial and non-commercial purposes", "No permission needed (though attribution is appreciated!)"다. 금지하는 것은 "Images cannot be sold without significant modification"과 "Compiling images from Unsplash to replicate a similar or competing service"다.
Runary는 사진을 팔지 않고, 사진 모음 서비스를 만들지도 않는다. 기본 배경 6장을 앱에 넣어 쓰는 것이라 두 금지에 해당하지 않는다고 본다.

**3. 사진 속에 사람, 로고, 사유물이 없다.** 6장을 직접 열어 사람 얼굴과 상표가 눈에 띄게 찍혔는지 봤다. 없다. 스프린트 레인 사진의 `100m SPRINT`는 트랙에 칠해진 글자이고, 레인 번호 사진의 숫자도 트랙 표시다.

## 확인하지 못한 것

- **Unsplash가 이 6장을 지금도 CC0로 본다는 확인 `[확인 필요]`.** Unsplash는 2017년 6월 5일 무렵 라이선스를 CC0에서 Unsplash 라이선스로 바꿨고, 그 전에 올라온 사진은 CC0로 남는다고 알고 있다. 그러나 라이선스 페이지에는 이 내용이 없었고, 이 내용을 Unsplash 쪽에서 직접 확인하지는 못했다. 근거는 커먼즈의 표기와 Wayback Machine 보관본이다.
- **보관본 날짜가 6월 이후인 사진이 둘 있다 `[확인 필요]`.** 커먼즈 파일 페이지가 가리키는 Wayback 보관본 날짜는 아래와 같다. `새벽 들길`(2017-07-08)과 `호수 안개`(2017-06-28)는 라이선스가 바뀐 뒤에 보관됐다. 사진의 촬영일은 각각 2016-06-05, 2015-09-08이라 그 전에 올라온 것으로 보이지만 Unsplash 업로드 날짜는 확인하지 못했다.

  | 사진 | Wayback 보관일 |
  |---|---|
  | 트랙 라인 | 2017-05-10 |
  | 트랙 레인 | 2017-05-10 |
  | 스프린트 | 2016-10-02 |
  | 새벽 들길 | 2017-07-08 |
  | 호수 안개 | 2017-06-28 |
  | 해 질 녘 도로 | 2017-05-09 |

  CC0가 아니더라도 위 Unsplash 라이선스가 이 사용을 허용한다. 그래서 위험은 낮다고 보지만, 둘 다 확실히 하려면 이 두 장을 다른 사진으로 바꾸면 된다.
- **커먼즈 업로더의 라이선스 표기가 맞는지는 우리가 검증하지 못한다.** 커먼즈는 업로드된 파일의 라이선스 표기를 신뢰하는 구조다.
- **App Store 심사에서 문제가 되는지는 확인하지 않았다.** 출처 표시 의무가 없는 사진이라 별도 신고 항목은 없다고 본다.

## 지키는 것

- 사진마다 출처 URL, 작가, 라이선스를 이 문서에 남긴다
- 얼굴이 알아볼 정도로 찍힌 사람, 상표, 건물 외관이 주인공인 사진은 쓰지 않는다
- 사진을 바꿀 때는 이 문서의 표와 `frontend/src/constants/drawing-backgrounds.ts`를 같이 고친다. 서버가 받는 값 `default-1~6`의 순서는 바꾸지 않는다
- 앱 안에 출처를 보여 주는 화면은 아직 없다. 법적으로 필요하지는 않지만 작가에게 감사를 표하려면 설정 화면에 크레딧을 넣을 수 있다 `[확인 필요]`
