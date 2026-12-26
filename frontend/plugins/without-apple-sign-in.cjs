const { withEntitlementsPlist } = require('@expo/config-plugins');

// 계정 입구는 서버 주소가 있는 빌드에서만 나온다(src/lib/account.ts). Apple 로그인 권한도 같은 조건으로 넣는다.
// expo-apple-authentication은 설치돼 있으면 권한을 넣는다. 그 뒤에 빼야 하므로 app.config.js에서 플러그인 목록 맨 앞에 둔다.
// 먼저 등록한 플러그인의 수정이 가장 나중에 실행된다.
// 알림 권한(expo-notifications)도 같다. 서버가 없는 빌드에는 보낼 곳이 없다.
// 권한이 들어간 앱은 Sign in with Apple과 Push Notifications를 포함한 배포 프로파일이 있어야 서명된다(docs/ops/build-and-dev-commands.md 2026-12-12).
function withoutAppleSignIn(config) {
  if (process.env.EXPO_PUBLIC_API_URL) return config;
  delete config.ios.usesAppleSignIn;
  return withEntitlementsPlist(config, mod => {
    delete mod.modResults['com.apple.developer.applesignin'];
    delete mod.modResults['aps-environment'];
    return mod;
  });
}

module.exports = withoutAppleSignIn;
