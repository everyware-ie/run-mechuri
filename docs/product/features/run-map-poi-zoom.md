# 러닝 지도의 가게 이름 숨김과 준비 지도 확대

- FRD: [자체 러닝 측정 FRD](../../specs/frd/internal-run-tracking.md) §1-2 러닝 지도
- QA: [QA 기록](../../ops/qa-log.md) 2026-11-19 "측정을 마친 화면의 지도에 가게 정보와 위치가 보임", 2026-11-10 "러닝 준비 화면의 지도를 더 확대해서 보여 주기"
- 개선 기록: [2026-12-05 러닝 지도](../../changes/2026-12-05-run-map-poi-zoom.md)
- 구현 상태: 진행 중 (2026-12-05)

## 구현 노트

- 지도는 `frontend/src/components/run-map.tsx` 하나를 준비·측정 중·기록 상세가 같이 쓴다. 바꾸는 곳도 여기 한 곳이다
- 관심 장소: react-native-maps 1.27.2의 `showsPointsOfInterests={false}`. 길 이름과 지형은 남는다
- 확대: 현재 위치를 따라가는 지도(`overview`가 아닌 경우)의 시작 범위를 `latitudeDelta` 0.008에서 0.004로 줄인다. 기록 상세(`overview`)는 지금처럼 경로 전체에 맞춘다

## 어긋남 기록

없음
