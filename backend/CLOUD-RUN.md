# Runary 로그인 서버: Cloud Run + Neon

## 기존 서버에 배포하기

2026-12-15 기준 서울 리전의 서비스는 `runary-prod`다. GitHub에서 리뷰받은 PR을 `main`에 머지하면 Cloud Build의 전역 트리거가 실행된다. 경로 필터가 없어 문서만 바뀌어도 빌드될 수 있다. 평소 배포에는 Neon 비밀번호나 Apple 개인 키가 필요 없다.

1. 팀 관리자에게 GitHub 저장소 접근 권한과 GCP 프로젝트의 Cloud Build·Cloud Run·로그 조회 권한을 받는다. 직접 트리거를 실행하거나 트래픽을 바꿀 때만 해당 권한을 추가로 요청한다.
2. 머지 전에 CI를 확인한다. DB 변경은 [마이그레이션 폴더](src/main/resources/db/migration/)에 다음 번호로 추가한다. Neon production에 적용한 V1~V3는 수정하지 않는다.
3. 머지 후 Google Cloud 콘솔의 Cloud Build 기록에서 리전을 전역으로 설정한다. 커밋 SHA와 빌드 성공을 확인한다. 실패 시 이전 빌드를 무작정 재시도하지 말고 트리거의 대상 브랜치와 `backend/Dockerfile`, 빌드 컨텍스트 `backend/`를 확인한다.
4. 아래 명령으로 실제 서비스까지 확인한다. 프로젝트 ID는 팀 GCP 콘솔에서 확인하고 본인 계정으로 로그인한다.

```sh
gcloud auth login
export GOOGLE_CLOUD_PROJECT='<팀 GCP 프로젝트 ID>'
gcloud builds list --project "$GOOGLE_CLOUD_PROJECT" --region global --limit 5
gcloud run services describe runary-prod --region asia-northeast3 --project "$GOOGLE_CLOUD_PROJECT" --format='yaml(status.latestCreatedRevisionName,status.latestReadyRevisionName,status.traffic,status.url,spec.template.spec.containers[0].image)'
RUNARY_URL=$(gcloud run services describe runary-prod --region asia-northeast3 --project "$GOOGLE_CLOUD_PROJECT" --format='value(status.url)')
curl -sS -o /dev/null -w '%{http_code}\n' "$RUNARY_URL/me"
curl -sS -o /dev/null -w '%{http_code}\n' "$RUNARY_URL/boards/current"
```

이미지 태그가 머지 SHA와 같고 최신 생성 리비전이 준비된 리비전과 일치하며 트래픽 100%를 받는지 본다. 앱이 직접 접속하는 현재 설정에서 두 요청은 토큰이 없어 401이 정상이다. 403이면 Cloud Run 호출 권한부터 확인한다. 기동 실패는 해당 리비전 로그에서 Flyway, Hibernate, 시크릿 참조 오류를 확인한다.

장애가 나면 Cloud Run의 리비전 탭에서 이전 정상 버전이 현재 DB와 호환되는지 확인한 뒤 트래픽 관리에서 그 버전에 100%를 배정한다. DB 변경은 자동으로 되돌아가지 않는다. 수정 배포가 끝나면 최신 리비전으로 트래픽을 돌리고 위 검사를 반복한다.

## 합동 그리기 확인

테스트 계정 A가 기본 배경으로 판을 만들고 한 칸을 채운다. B는 초대 링크로 참여해 A의 칸을 확인하고 자기 칸을 채운다. A가 판을 나갔다 다시 들어와 두 칸을 확인한다.

[앱](../frontend/src/lib/drawing.ts)은 JWT를 붙여 요청하고 [서버](src/main/java/com/mechuri/runary/drawing/DrawingService.java)는 판, 참여자, 칸을 각각 `board`, `board_member`, `board_cell`에 저장한다. 판 화면에 다시 들어올 때 조회하며 실시간으로 갱신하지 않는다. 사진 원본은 컨테이너 파일로 저장하므로 다른 인스턴스나 재배포 후에는 보이지 않을 수 있다.

## 알림 켜기

합동 그리기의 iOS 알림([FRD §16 알림](../docs/specs/frd/group-drawing.md#16-알림-2026-12-19))은 아래를 모두 넣어야 나간다. 넣기 전에도 서버는 그대로 돌고 알림만 보내지 않는다. 2026-12-27에 지민에게 부탁했다([부탁한 설정](../docs/ops/jimin-setup-requests.md)).

1. App ID(`com.mechuri.runmechuri`)의 Push Notifications는 2026-12-27에 켰다. Apple Developer 사이트의 Keys에서 Apple Push Notifications service를 켠 키를 만들고 `.p8`을 받는다. 한 번만 받을 수 있다. 키의 환경은 Sandbox와 Production을 모두 고른다
2. Secret Manager에 아래 세 가지를 넣고 런타임 서비스 계정에 Secret Accessor를 준다. `.p8`과 토큰은 Git이나 채팅에 올리지 않는다

| 설정 | Secret Manager 이름 |
|---|---|
| 알림 키의 Key ID | runary-apns-key-id |
| 알림 키 `.p8` | runary-apns-p8 |
| Scheduler가 보내는 토큰. `openssl rand -hex 32`로 만든다 | runary-scheduler-token |

3. Cloud Run에 연결한다. `.p8`은 Apple 로그인 키와 다른 폴더에 둔다. 한 폴더에는 시크릿 하나만 붙는다

```sh
gcloud run services update runary-prod --region asia-northeast3 --project "$GOOGLE_CLOUD_PROJECT" \
  --update-env-vars "RUNARY_APNS_PRIVATE_KEY_PATH=/var/run/runary-apns/AuthKey.p8" \
  --update-secrets "RUNARY_APNS_KEY_ID=runary-apns-key-id:1,RUNARY_SCHEDULER_TOKEN=runary-scheduler-token:1,/var/run/runary-apns/AuthKey.p8=runary-apns-p8:1"
```

4. Cloud Scheduler 작업 두 개를 만든다. 서버는 쓰는 사람이 없으면 꺼져 있어서 스스로 때를 맞추지 못한다. 시각에 따라 무엇을 보낼지는 서버가 정하고, 여러 번 불러도 한 번만 보낸다

```sh
RUNARY_URL=$(gcloud run services describe runary-prod --region asia-northeast3 --project "$GOOGLE_CLOUD_PROJECT" --format='value(status.url)')
TOKEN=$(gcloud secrets versions access 1 --secret runary-scheduler-token --project "$GOOGLE_CLOUD_PROJECT")
for job in "runary-push-morning|0 8,9 * * *" "runary-push-evening|50 20 * * *"; do
  gcloud scheduler jobs create http "${job%%|*}" --schedule "${job##*|}" --time-zone Asia/Seoul \
    --location asia-northeast3 --project "$GOOGLE_CLOUD_PROJECT" --uri "$RUNARY_URL/internal/push" --http-method POST \
    --headers "X-Scheduler-Token=$TOKEN" --attempt-deadline 120s --max-retry-attempts 2 --min-backoff 60s
done
```

5. `gcloud scheduler jobs run runary-push-morning --location asia-northeast3 --project "$GOOGLE_CLOUD_PROJECT"`으로 한 번 불러 보고 로그에서 204를 확인한다. 404면 토큰이 다르거나 시크릿이 연결되지 않았다. 실제 알림은 새 앱을 깐 아이폰 두 대로 본다

## 새 환경을 처음 만들 때만

아래 명령은 빈 DB와 비공개 서비스로 시작하는 예시다. 기존 서비스에 실행하면 외부 앱 접속과 시크릿 설정이 바뀔 수 있다. 운영 배포에는 위의 자동 배포 절차를 사용한다.

### 준비

- Google Cloud 프로젝트에서 결제를 연결하고 Cloud Run, Cloud Build, Artifact Registry, Secret Manager API를 활성화한다. Source deploy용 IAM과 별도의 런타임 서비스 계정을 준비한다.
- Neon에서 Free 프로젝트와 **새 PostgreSQL DB**를 만든다. 로컬 H2 데이터가 실제로 이관돼야 하는 경우, 빈 DB 배포를 시작하기 전에 별도로 데이터를 이전하고 대사한다.
- Neon 연결 정보의 호스트와 DB 이름으로 `jdbc:postgresql://<host>/<db>?sslmode=verify-full&sslfactory=org.postgresql.ssl.DefaultJavaSSLFactory`을 만든다. 로그인 이름과 비밀번호는 URL에 넣지 않는다.
- Cloud Run 런타임 서비스 계정에는 아래 Secret Manager 항목에만 Secret Accessor를 부여한다. DB 비밀번호, JWT 키 또는 Apple .p8을 Git이나 채팅에 올리지 않는다. JWT 서명 키는 `openssl rand -base64 32`로 생성하고 재배포 때 재생성하지 않는다.

| 설정 | Secret Manager 이름 |
|---|---|
| JDBC 주소, DB 로그인, DB 비밀번호 | runary-db-jdbc, runary-db-user, runary-db-password |
| 앱 JWT 서명 키 | runary-jwt |
| Apple Key ID와 .p8 파일 | runary-apple-key-id, runary-apple-p8 |

### 첫 배포

`backend/`에서 실행한다. 아래는 위 이름으로 버전 1을 생성한 경우의 예시다. 런타임 계정과 프로젝트 ID는 입력값이다.

```sh
gcloud run deploy runary-prod \
  --project "$GOOGLE_CLOUD_PROJECT" \
  --region asia-northeast3 \
  --source . \
  --service-account "$RUNARY_SERVICE_ACCOUNT" \
  --port 8080 --memory 1Gi --cpu 1 --concurrency 16 \
  --min 0 --max 2 --cpu-throttling --cpu-boost \
  --no-allow-unauthenticated \
  --set-env-vars "RUNARY_APPLE_PRIVATE_KEY_PATH=/var/run/runary-secrets/AuthKey.p8" \
  --set-secrets "RUNARY_DATABASE_JDBC_URL=runary-db-jdbc:1,RUNARY_DATABASE_USER=runary-db-user:1,RUNARY_DATABASE_PASSWORD=runary-db-password:1,APP_JWT_SECRET=runary-jwt:1,RUNARY_APPLE_KEY_ID=runary-apple-key-id:1,/var/run/runary-secrets/AuthKey.p8=runary-apple-p8:1"
```

- `--cpu-boost`는 켜질 때만 CPU를 더 주는 옵션이다. 2026-12-16에 켠 것과 끈 것을 세 번씩 배포해 비교했더니 Spring Boot가 뜨는 시간이 평균 22.3초에서 14.3초로 줄었다(약 36%, 표본 8개). 빼면 다시 느려지니 `--no-cpu-boost`로 바꾸지 않는다.
- 최초 설정은 빈 PostgreSQL DB에 한정한다. Flyway가 초기 스키마를 만들고 Hibernate가 이를 검증한다. 이후 스키마 변경은 새 Flyway 마이그레이션으로 추가한다.
- Private 상태에서 Cloud Run 프록시를 통해 앱 응답부터 확인한다. 토큰 없이 계정/기록 API를 호출하면 앱 수준에서 401이어야 한다. 앱에서 직접 붙이는 단계에서만 HTTPS 외부 접근을 열고 API 자체의 토큰 검증은 유지한다.
- 현재 main에는 업로드 API만 있고, 새 기기에서 내려받는 기록 복원 API는 없다. 이 상태에서는 내부 테스트만 하고, 실제 사용자에게 백업을 제공하기 전에 [로그인 FRD의 복원](../docs/specs/frd/account-login.md#5-3-복원)을 구현하거나 팀과 공개 범위를 조정한다.
- 가짜 러닝 기록으로 백업, 재시도 시 중복 방지, 재배포 후 복원, 계정 삭제를 테스트한다. Apple 탈퇴는 로그 또는 Apple 응답으로 토큰 해지도 별도로 확인한다.
- 앱 공개 직전에는 오프라인에서 기존 기기 기록이 열리는지 확인한다. Privacy Label·처리방침과 실제로 백업되는 데이터 범위도 대조한다.
- 결제 예산 알림을 만들고 Artifact Registry 이미지 정리 정책을 설정한다. 최소 인스턴스 0과 무료 요금제는 0원 보장이 아니다. DB 복구는 기존 데이터를 덮기 전에 별도 DB에서 시험한다.
