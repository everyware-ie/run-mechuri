const base = require('./app.json').expo;
module.exports = () => {
  const config = JSON.parse(JSON.stringify(base));
  const internal = process.env.RUNARY_INTERNAL_TRACKING === '1';
  config.extra = { ...config.extra, internalTracking: internal };
  config.ios.infoPlist.RunaryInternalTracking = internal;
  // 카카오 네이티브 앱 키는 .env.local(로컬)·EAS 환경변수로만 넣는다. 없으면 카카오 로그인만 빠진다.
  const kakaoKey = process.env.EXPO_PUBLIC_KAKAO_NATIVE_APP_KEY;
  if (kakaoKey) config.plugins.push(['@react-native-kakao/core', { nativeAppKey: kakaoKey, ios: { handleKakaoOpenUrl: true } }]);
  // 서버 주소가 없는 빌드는 Apple 로그인 권한을 뺀다. 다른 플러그인보다 나중에 실행되도록 맨 앞에 둔다.
  config.plugins.unshift('./plugins/without-apple-sign-in.cjs');
  if (internal) {
    config.ios.infoPlist.NSSupportsLiveActivities = true;
    config.ios.infoPlist.CFBundleURLTypes.push({ CFBundleURLSchemes: ['frontend'] });
    config.ios.infoPlist.NSLocationWhenInUseUsageDescription = '러닝 중 위치와 시각을 기기에 저장해 경로와 거리를 측정합니다. 화면 잠금과 다른 앱 사용 중에도 측정을 이어갑니다.';
    config.ios.infoPlist.NSHealthShareUsageDescription = '건강 앱의 러닝 기록, 경로, 심박, 활동 에너지와 걸음 수를 읽어 러닝 지표와 경로를 결과물로 만들고 러닝 중과 종료 후 심박을 확인합니다.';
    config.ios.infoPlist.NSMotionUsageDescription = '러닝 중 걸음 수와 케이던스를 측정합니다.';
    config.ios.infoPlist.NSHealthUpdateUsageDescription = '완료한 Runary 러닝의 운동 기록과 경로를 저장하고 기존 심박을 운동에 연결합니다. 허용하지 않아도 Runary에서 측정하고 보관할 수 있습니다.';
    config.ios.infoPlist.UIBackgroundModes = [...new Set([...config.ios.infoPlist.UIBackgroundModes, 'location'])];
    config.plugins.push('./plugins/with-run-tracking.cjs');
    config.plugins.push('./plugins/with-run-live-activity.cjs');
    config.extra.eas.build = { ...config.extra.eas.build, experimental: { ios: { appExtensions: [
      { targetName: 'RunaryWatch', bundleIdentifier: `${config.ios.bundleIdentifier}.watch`, entitlements: { 'com.apple.developer.healthkit': true } },
      { targetName: 'RunaryLiveActivity', bundleIdentifier: `${config.ios.bundleIdentifier}.liveactivity`, entitlements: {} },
    ] } } };
  }
  return config;
};
