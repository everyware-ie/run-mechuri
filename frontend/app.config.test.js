const { afterEach, describe, expect, test } = require('@jest/globals');
const koStrings = require('./locales/ko.json');
const configure = require('./app.config');

// App Store 제공 언어는 앱 본체의 .lproj 폴더로 정해진다. ko.lproj나 기본 언어 ko가 빠지면 English로 뜬다.
// 원인과 반영 시점: docs/ops/build-and-dev-commands.md 2026-12-03 기록
describe('App Store 제공 언어', () => {
  const prior = process.env.RUNARY_INTERNAL_TRACKING;
  afterEach(() => {
    if (prior === undefined) delete process.env.RUNARY_INTERNAL_TRACKING;
    else process.env.RUNARY_INTERNAL_TRACKING = prior;
  });

  test.each([['공개', undefined], ['내부 측정', '1']])('%s 빌드는 한국어 폴더를 만들고 기본 언어가 한국어다', (_, flag) => {
    if (flag === undefined) delete process.env.RUNARY_INTERNAL_TRACKING;
    else process.env.RUNARY_INTERNAL_TRACKING = flag;
    const config = configure();
    expect(config.ios.infoPlist.CFBundleDevelopmentRegion).toBe('ko');
    expect(config.locales).toEqual({ ko: './locales/ko.json' });
  });

  test('한국어 폴더의 표시 이름이 앱 이름과 같다', () => {
    // ko.lproj의 값이 Info.plist보다 앞서므로, 앱 이름을 바꾸면 이 파일도 함께 바꿔야 홈 화면 이름이 바뀐다.
    expect(koStrings.ios.CFBundleDisplayName).toBe(configure().name);
  });

  test('한국어 폴더는 iOS에만 쓰고 권한 안내를 넣지 않는다', () => {
    // 맨 위 키는 Android strings.xml에도 들어간다.
    expect(Object.keys(koStrings)).toEqual(['ios']);
    // 권한 안내를 넣으면 한국어 기기에서 내부 측정 빌드의 안내(app.config.js)를 덮어쓴다.
    expect(Object.keys(koStrings.ios).filter(key => key.startsWith('NS'))).toEqual([]);
  });
});

// 계정 입구(src/lib/account.ts)와 Apple 로그인, 알림 권한은 서버 주소가 있는 빌드에만 들어간다.
// 권한이 들어간 앱은 Sign in with Apple과 Push Notifications를 포함한 배포 프로파일이 있어야 서명된다. docs/ops/build-and-dev-commands.md 2026-12-12 기록
describe('Apple 로그인과 알림 권한', () => {
  const { getPrebuildConfigAsync } = require('@expo/prebuild-config');
  const { compileModsAsync } = require('@expo/config-plugins');
  const projectRoot = require('node:path').dirname(require.resolve('./app.config'));
  const prior = process.env.EXPO_PUBLIC_API_URL;
  afterEach(() => {
    if (prior === undefined) delete process.env.EXPO_PUBLIC_API_URL;
    else process.env.EXPO_PUBLIC_API_URL = prior;
  });
  // expo prebuild와 같은 순서로 플러그인을 적용한 뒤의 권한 목록. expo-apple-authentication이 넣는 권한까지 포함한다.
  const entitlements = async () => {
    const { exp } = await getPrebuildConfigAsync(projectRoot, { platforms: ['ios'] });
    const result = await compileModsAsync(exp, { projectRoot, platforms: ['ios'], introspect: true, assertMissingModProviders: false });
    return result._internal.modResults.ios.entitlements;
  };

  test('서버 주소가 없는 빌드에는 넣지 않는다', async () => {
    delete process.env.EXPO_PUBLIC_API_URL;
    const without = await entitlements();
    expect(without).not.toHaveProperty(['com.apple.developer.applesignin']);
    expect(without).not.toHaveProperty(['aps-environment']);
  }, 30000);

  test('서버 주소가 있는 빌드에는 넣는다', async () => {
    process.env.EXPO_PUBLIC_API_URL = 'https://api.example.com';
    const withServer = await entitlements();
    expect(withServer).toHaveProperty(['com.apple.developer.applesignin'], ['Default']);
    expect(withServer).toHaveProperty(['aps-environment']);
  }, 30000);
});

// 러너리즈 초대 링크(group-drawing FRD §3). infoPlist에 CFBundleURLTypes를 직접 적으면 expo의 scheme 값은 Info.plist에 들어가지 않는다.
// 그래서 두 곳에 모두 적고, 빌드될 Info.plist로 확인한다. frontend는 1.1.0까지 보낸 링크다.
describe('초대 링크 주소', () => {
  const { getPrebuildConfigAsync } = require('@expo/prebuild-config');
  const { compileModsAsync } = require('@expo/config-plugins');
  const projectRoot = require('node:path').dirname(require.resolve('./app.config'));
  test('공개 빌드의 앱이 runary://와 frontend://를 연다', async () => {
    const { exp } = await getPrebuildConfigAsync(projectRoot, { platforms: ['ios'] });
    const result = await compileModsAsync(exp, { projectRoot, platforms: ['ios'], introspect: true, assertMissingModProviders: false });
    const schemes = result._internal.modResults.ios.infoPlist.CFBundleURLTypes.flatMap((type) => type.CFBundleURLSchemes);
    expect(schemes).toEqual(expect.arrayContaining(['runary', 'frontend', 'fb1057312323881185']));
    expect(exp.scheme).toEqual(['runary', 'frontend']);
  }, 30000);

  test('카카오 키가 있는 빌드는 카카오톡을 열고, 카드에서 여는 주소를 받는다', async () => {
    const prior = process.env.EXPO_PUBLIC_KAKAO_NATIVE_APP_KEY;
    process.env.EXPO_PUBLIC_KAKAO_NATIVE_APP_KEY = 'testkey';
    try {
      const { exp } = await getPrebuildConfigAsync(projectRoot, { platforms: ['ios'] });
      const { infoPlist } = (await compileModsAsync(exp, { projectRoot, platforms: ['ios'], introspect: true, assertMissingModProviders: false }))._internal.modResults.ios;
      expect(infoPlist.CFBundleURLTypes.flatMap((type) => type.CFBundleURLSchemes)).toContain('kakaotestkey');
      expect(infoPlist.LSApplicationQueriesSchemes).toEqual(expect.arrayContaining(['kakaolink', 'instagram-stories']));
    } finally {
      if (prior === undefined) delete process.env.EXPO_PUBLIC_KAKAO_NATIVE_APP_KEY;
      else process.env.EXPO_PUBLIC_KAKAO_NATIVE_APP_KEY = prior;
    }
  }, 30000);
});
