# 다른 카카오계정으로 로그인

2026-12-15 지민과 [로그인 FRD](../../specs/frd/account-login.md) §3-1 로그인 수단 선택의 변경을 확인했다.

기본 버튼은 SDK 기본값을 유지한다. 보조 링크만 useKakaoAccountLogin과 Login 프롬프트를 쓴다. 취소와 재시도는 같은 로그인 흐름을 따른다.

[개선 기록](../../changes/2026-12-15-kakao-account.md)
