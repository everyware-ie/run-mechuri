---
title: 합동 그리기 로컬 테스트 방법 (시뮬레이터와 실기기)
product: running
type: ops
status: draft
updated: 2026-12-14
---

# 합동 그리기 로컬 테스트 방법

합동 그리기는 서버가 필요한데 아직 호스팅된 서버가 없어서 TestFlight 빌드에서는 쓸 수 없다. 그래서 **내 맥에서 서버를 켜고, 그 서버에 시뮬레이터나 실기기의 개발용 앱을 붙여** 확인한다. 2026-12-14에 지응이 이 방법으로 시뮬레이터와 실기기에서 확인했고, 다른 맥북에서도 똑같이 할 수 있게 정리했다.

처음 해 보는 사람이 이 문서만 보고 따라 할 수 있게 쓴다. Claude Code에 시킬 때 쓰는 프롬프트는 [맨 아래](#claude-code에-붙여-넣을-프롬프트)에 있다.

## 이 방법으로 확인할 수 있는 것

| 확인 | 시뮬레이터 | 실기기 |
|---|---|---|
| 함께 그리기 화면, 칸 채우기, 경로 스타일 고르기 | 가능 | 가능 |
| 이미지·영상 만들기 화면 | 가능 | 가능 |
| 사진 앱에 저장 | 불가능 | 가능 |
| 인스타그램 스토리 열기 | 불가능(인스타그램이 없다) | 가능 |

시뮬레이터는 화면을 손으로 누를 수 없어서 링크로 화면을 이동한다. 버튼을 눌러 봐야 하는 확인은 실기기에서 한다.

## 준비물

- Mac, Xcode(시뮬레이터 포함), Node, Java 21, 이 저장소를 받아 둔 상태
- `frontend/`에서 `npm install`을 한 번 한 상태
- 실기기로 확인하려면: 개발용 앱이 설치된 아이폰. 아이폰은 맥과 **같은 와이파이**에 있어야 한다

## 한눈에 보는 순서

| 순서 | 할 일 | 어디서 |
|---|---|---|
| 1 | JWT 키를 만들고 서버를 켠다 | 터미널 1 |
| 2 | 데모 함께 그리기를 만든다 | 터미널 2 |
| 3 | 개발용 앱을 시뮬레이터나 실기기에 설치한다 | 한 번만 |
| 4 | 임시 코드(데모 패치)를 적용하고 `.env.local`을 쓴다 | `frontend/` |
| 5 | 개발 서버(Metro)를 켜고 앱을 연결한다 | 터미널 3 |
| 6 | 링크로 화면을 열고 직접 눌러 본다 | 시뮬레이터나 실기기 |
| 7 | 끝나면 임시 코드를 되돌린다 | `frontend/` |

## 1. 서버 켜기

서버는 로그인 토큰을 서명할 키(`app.jwt-secret`)가 있어야 켜진다. 이 키는 저장소에 두지 않는다. 테스트용이니 새로 만들면 된다. 같은 터미널에서 서버와 데모 함께 그리기 스크립트가 같은 키를 써야 하므로 환경변수로 넘긴다.

```bash
cd backend
export APP_JWT_SECRET=$(openssl rand -base64 32)

SERVER_PORT=8090 \
SPRING_DATASOURCE_URL="jdbc:h2:file:/tmp/runary-demo/runary" \
SPRING_DATASOURCE_USERNAME=sa SPRING_DATASOURCE_PASSWORD= \
./gradlew bootRun
```

- 데이터는 `/tmp/runary-demo/`의 H2 파일 DB에 쌓인다. 지우고 싶으면 서버를 끄고 그 폴더를 지운다
- 서버는 `0.0.0.0`으로 열려 있어 같은 와이파이의 실기기가 접속할 수 있다
- 확인: `curl -s -o /dev/null -w "%{http_code}\n" localhost:8090/boards/current`가 `401`이면 켜진 것이다(토큰이 없어서 401이 정상이다)

## 2. 데모 함께 그리기 만들기

서버가 켜진 뒤, **1번과 같은 터미널**(`APP_JWT_SECRET`이 들어 있는 곳)에서 실행한다.

```bash
python3 scripts/group-drawing-demo/seed.py
```

[seed.py](../../scripts/group-drawing-demo/seed.py)가 데모 사용자 1~10의 토큰을 만들어 함께 그리기 3개를 만든다.

| 함께 그리기 | 내용 | 쓰임 |
|---|---|---|
| `four` | 4명이 모두 채운 함께 그리기. 경로 선 스타일이 기본, 네온, 점선으로 섞여 있다 | 함께 그리기 화면, 이미지, 영상 |
| `ten` | 10명이 모두 채운 함께 그리기 | 10칸 두 줄 배치 확인 |
| `mine` | 3명이 채웠고 사용자 1만 비어 있는 함께 그리기 | 칸 채우기와 `+`가 아래에 붙는 모습 |

스크립트는 마지막에 다음을 출력한다. 그대로 복사해서 쓴다.

- `EXPO_PUBLIC_DEMO_TOKEN=...`: 4번에서 `.env.local`에 넣는다. 사용자 1의 토큰이고 30일 뒤 만료된다
- 함께 그리기를 여는 `xcrun simctl openurl` 명령 4줄: 6번에서 쓴다

## 3. 개발용 앱 설치

개발용 앱은 한 번 설치해 두면 코드를 고쳐도 다시 설치하지 않아도 된다. 네이티브 코드(Swift)나 패키지가 바뀌었을 때만 다시 만든다.

### 시뮬레이터

```bash
cd frontend
xcrun simctl list devices booted            # 켜진 시뮬레이터. 없으면 아래로 켠다
open -a Simulator
npx expo run:ios --device "<시뮬레이터 이름 또는 UDID>" --no-bundler
```

- `No devices are booted`가 나오면 시뮬레이터를 켜고(`open -a Simulator`) 다시 한다
- Xcode 27을 쓰는 맥에서는 앱이 로고에서 멈출 수 있다. [빌드·개발 명령어 모음](build-and-dev-commands.md)의 "Xcode 27 로컬 빌드 실행 실패와 EAS 개발 빌드" 절을 따른다

### 실기기

내 맥의 Apple 계정이 팀(`BT2KSYYPDF`) 계정이 아니면 Xcode로 직접 설치할 수 없다(식별자 등록 오류가 난다). **EAS 개발용 빌드**로 만든다.

```bash
cd frontend
# 내 아이폰이 등록돼 있는지 확인한다
npx eas-cli device:list --apple-team-id BT2KSYYPDF --non-interactive

# 개발용 빌드를 만든다(10~20분)
npx eas-cli build --platform ios --profile development --non-interactive --no-wait
```

- 아이폰이 목록에 없으면 `npx eas-cli device:create`로 등록해야 하고, 팀 계정 소유자(지민)의 Apple 계정이 필요하다
- 빌드가 `FINISHED`가 되면 EAS 빌드 페이지의 설치 링크를 아이폰 Safari로 열어 설치한다. 케이블로 연결해 두었다면 IPA를 받아 맥에서 설치할 수도 있다.

```bash
xcrun devicectl list devices                 # 연결된 아이폰의 식별자
xcrun devicectl device install app --device <식별자> 받은파일.ipa
```

- 처음 설치하면 설정 → 일반 → VPN 및 기기 관리에서 개발자 앱을 **신뢰**해야 열린다. 설정 → 개인정보 보호 및 보안 → **개발자 모드**도 켜져 있어야 한다
- 같은 번들 ID(`com.mechuri.runmechuri`)라서 아이폰의 TestFlight 앱이 개발용 앱으로 바뀐다. TestFlight 앱은 나중에 다시 설치하면 된다

## 4. 임시 코드와 `.env.local`

로그인 없이 데모 사용자로 들어가고, 이번 주 기록이 없어도 칸을 채울 수 있게 **임시 코드**를 적용한다. 환경변수 `EXPO_PUBLIC_DEMO_TOKEN`이 있을 때만 동작하는 패치라서, 환경변수가 없으면 평소와 똑같이 동작한다. **이 코드는 커밋하지 않는다.**

```bash
# 저장소 루트에서
git apply scripts/group-drawing-demo/demo-login.patch
```

[demo-login.patch](../../scripts/group-drawing-demo/demo-login.patch)가 바꾸는 것은 두 파일이다.

| 파일 | 바뀌는 것 |
|---|---|
| `frontend/src/lib/account.ts` | 저장된 토큰 대신 `EXPO_PUBLIC_DEMO_TOKEN`을 쓰고 로그인 확인을 건너뛴다 |
| `frontend/src/app/drawing/pick.tsx` | 건강 앱 권한 요청을 건너뛰고, 목록에 오늘 날짜의 가짜 기록(하트 경로 5.00km, 3.20km)을 끼운다 |

그다음 `frontend/.env.local`(git에 올라가지 않는다)에 두 줄을 쓴다.

```
EXPO_PUBLIC_API_URL=http://<서버 주소>:8090
EXPO_PUBLIC_DEMO_TOKEN=<2번 스크립트가 출력한 값>
```

`<서버 주소>`는 앱이 접속하는 곳에 따라 다르다.

- **시뮬레이터만** 쓸 때: `localhost`
- **실기기**: 맥의 같은 와이파이 주소. `ipconfig getifaddr en0`로 확인한다. **맥에 네트워크가 둘 이상**(와이파이와 이더넷 등)이면 `en1` 같은 주소도 있는데, 폰이 실제로 닿는 쪽을 써야 한다. 5번에서 Metro가 켜진 뒤 `lsof -nP -iTCP:8081 | grep ESTABLISHED`를 보면 폰이 어느 주소로 접속하는지 나온다

`.env.local`을 바꾸면 Metro를 `--clear`로 다시 켠다.

## 5. 개발 서버(Metro) 켜고 앱 연결

```bash
cd frontend
npx expo start --dev-client --lan --port 8081 --clear
```

### 시뮬레이터에 연결

```bash
xcrun simctl openurl booted "frontend://expo-development-client/?url=http%3A%2F%2F<맥 주소>%3A8081"
```

### 실기기에 연결

개발용 앱을 열고 개발 서버 주소 입력란에 `http://<맥 주소>:8081`을 직접 입력한다. 처음에는 "로컬 네트워크의 기기를 찾으려 합니다" 팝업이 뜨면 **허용**한다. 자동 검색이 안 되는 경우가 있어서 직접 입력하는 쪽이 확실하다. 번들을 처음 받을 때 1분쯤 걸린다.

## 6. 화면 열기

2번 스크립트가 출력한 함께 그리기 id를 `<id>`에 넣는다.

| 열고 싶은 화면 | 링크 |
|---|---|
| 함께 그리기 화면 | `frontend://drawing/<id>` |
| 칸 채우기(`mine` 함께 그리기의 4번째 칸) | `frontend://drawing/pick?id=<id>&slot=3` |
| 이미지·영상 만들기 | `frontend://drawing/result?id=<id>` |
| 영상 만들기 | `frontend://drawing/video?id=<id>` |

- 시뮬레이터: `xcrun simctl openurl booted "<링크>"`
- 실기기: `xcrun devicectl device process launch --device <식별자> --payload-url "<링크>" com.mechuri.runmechuri`. 앱 안에서 합동 그리기 카드로 들어가도 된다

실기기에서는 직접 눌러서 확인한다. 칸 채우기에서 `mine` 함께 그리기의 `+`를 눌러 가짜 기록을 올리면 4번째 칸으로 들어가고, 그 아래에 새 `+`가 생긴다. `이미지·영상 만들기`에서 `이미지로 저장`, `인스타그램 스토리에 올리기`, 영상 두 방식을 눌러 본다.

## 7. 끝나고 되돌리기

```bash
git apply -R scripts/group-drawing-demo/demo-login.patch   # 데모 패치 되돌리기
rm frontend/.env.local                                      # 다른 값을 쓰고 있었다면 원래대로 돌려 둔다
```

서버와 Metro는 터미널에서 `Ctrl+C`로 끈다. 커밋 전에 `grep -rn DEMO-TEMP frontend/src`가 아무것도 찾지 않는지 확인한다.

## 막혔을 때

| 증상 | 원인 | 해결 |
|---|---|---|
| 합동 그리기나 보관함에서 스피너만 돌거나 화면이 비어 있다 | 앱이 서버에 닿지 못한다. 로그인 확인 요청이 응답을 기다리고 있다 | `.env.local`의 서버 주소를 폰이 닿는 주소로 바꾸고 Metro를 `--clear`로 다시 켠다. 같은 와이파이인지 본다 |
| 로그인 화면으로 보낸다 | 데모 계정이 서버에 없어 서버가 토큰을 거절한다 | 4번의 패치가 적용됐는지, `.env.local`에 `EXPO_PUBLIC_DEMO_TOKEN`이 있는지 본다 |
| 칸 채우기에서 기록 목록이 비어 있다 | 이번 주 기록이 없다 | 4번의 패치로 가짜 기록이 보여야 한다. 패치가 적용됐는지 본다 |
| 시뮬레이터에 건강 접근 팝업이 떠서 화면을 가린다 | 건강 앱 권한 요청. 시뮬레이터에서는 눌러서 닫을 수 없다 | 4번의 패치가 건강 요청을 건너뛴다. 이미 떠 있으면 `xcrun simctl terminate booted com.mechuri.runmechuri` 뒤 앱을 다시 연다 |
| `이 기록 올리기`를 눌러도 반응이 없다 | 이름이 비어 있다. 데모 계정에는 닉네임이 없다 | 칸 미리보기의 이름 칸에 이름을 쓴다. 오류 문구는 올리기 버튼 위에 뜬다 |
| 서버가 `Wrong user name or password`로 꺼진다 | 같은 DB 파일을 다른 사용자 이름으로 만들었다 | 서버를 끄고 `/tmp/runary-demo/`를 지운 뒤 다시 켠다 |
| 서버가 `app.jwt-secret` 때문에 꺼진다 | JWT 키가 없다 | 1번의 `APP_JWT_SECRET`을 `export`한 터미널에서 서버를 켠다 |
| 영상에서 선 스타일이 안 보인다 | 개발용 앱의 네이티브 코드가 옛날 것이다 | 개발용 앱을 다시 설치한다(3번) |

## Claude Code에 붙여 넣을 프롬프트

다른 맥에서 Claude Code를 열고 저장소 루트에서 아래를 붙여 넣는다. 시뮬레이터로 할지 실기기로 할지, 맥의 와이파이 주소는 직접 알려 주거나 Claude에게 확인시킨다.

```
docs/ops/group-drawing-local-test.md를 읽고 그 순서대로 합동 그리기를 [시뮬레이터 / 실기기]에서 테스트할 수 있게 켜 줘. 테스트하는 것까지만 하면 돼.

할 일
1. 서버를 켜고(APP_JWT_SECRET은 새로 만들어서 쓰고) scripts/group-drawing-demo/seed.py로 더미 데이터(데모 함께 그리기)를 만들어 줘.
2. 데모 패치(scripts/group-drawing-demo/demo-login.patch)를 적용하고 frontend/.env.local을 써 줘. 서버 주소는 폰이 실제로 닿는 맥 주소로 해 줘.
3. Metro를 켜고 앱을 연결해 줘. 개발용 앱이 아직 없으면 문서 3번대로 설치해 줘.
4. 함께 그리기 화면을 링크로 열어서 내가 바로 테스트해 볼 수 있는 상태로 만들어 줘. 어떤 함께 그리기가 무엇인지 알려 줘.

지켜 줄 것
- 임시 코드(DEMO-TEMP)와 .env.local은 절대 커밋하지 마. 내가 끝났다고 하면 되돌려 줘.
- 서버 JWT 키와 토큰을 레포나 커밋에 넣지 마.
- 시뮬레이터에서 확인할 수 없는 것(사진 앱 저장, 인스타그램 열기)은 실기기에서 해야 한다고 알려 줘.
```
