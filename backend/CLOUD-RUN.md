# Runary 로그인 서버: Cloud Run + Neon

프로덕션 배포용 초안. 앱 빌드, App Store 버전, 기존 서비스 설정에는 손대지 않는다.

## 시작 전에

- Google Cloud 프로젝트에서 결제를 연결하고 Cloud Run, Cloud Build, Artifact Registry, Secret Manager API를 활성화한다. Source deploy용 IAM과 별도의 런타임 서비스 계정을 준비한다.
- Neon에서 Free 프로젝트와 **새 PostgreSQL DB**를 만든다. 로컬 H2 데이터가 실제로 이관돼야 하는 경우, 빈 DB 배포를 시작하기 전에 별도로 데이터를 이전하고 대사한다.
- Neon 연결 정보의 호스트와 DB 이름으로 `jdbc:postgresql://<host>/<db>?sslmode=verify-full&sslfactory=org.postgresql.ssl.DefaultJavaSSLFactory`을 만든다. 로그인 이름과 비밀번호는 URL에 넣지 않는다.
- Cloud Run 런타임 서비스 계정에는 아래 Secret Manager 항목에만 Secret Accessor를 부여한다. DB 비밀번호, JWT 키 또는 Apple .p8을 Git이나 채팅에 올리지 않는다. JWT 서명 키는 `openssl rand -base64 32`로 생성하고 재배포 때 재생성하지 않는다.

| 설정 | 초안의 Secret Manager 이름 |
|---|---|
| JDBC 주소, DB 로그인, DB 비밀번호 | runary-db-jdbc, runary-db-user, runary-db-password |
| 앱 JWT 서명 키 | runary-jwt |
| Apple Key ID와 .p8 파일 | runary-apple-key-id, runary-apple-p8 |

## 첫 배포

`backend/`에서 실행한다. 아래는 위 이름으로 버전 1을 생성한 경우의 예시다. 런타임 계정과 프로젝트 ID는 입력값이다.

```sh
gcloud run deploy runary-api \
  --project "$GOOGLE_CLOUD_PROJECT" \
  --region asia-northeast3 \
  --source . \
  --service-account "$RUNARY_SERVICE_ACCOUNT" \
  --port 8080 --memory 1Gi --cpu 1 --concurrency 16 \
  --min 0 --max 2 --cpu-throttling --no-cpu-boost \
  --no-allow-unauthenticated \
  --set-env-vars "RUNARY_APPLE_PRIVATE_KEY_PATH=/var/run/runary-secrets/AuthKey.p8" \
  --set-secrets "RUNARY_DATABASE_JDBC_URL=runary-db-jdbc:1,RUNARY_DATABASE_USER=runary-db-user:1,RUNARY_DATABASE_PASSWORD=runary-db-password:1,APP_JWT_SECRET=runary-jwt:1,RUNARY_APPLE_KEY_ID=runary-apple-key-id:1,/var/run/runary-secrets/AuthKey.p8=runary-apple-p8:1"
```

- 최초 설정은 빈 PostgreSQL DB에 한정한다. Flyway가 초기 스키마를 만들고 Hibernate가 이를 검증한다. 이후 스키마 변경은 새 Flyway 마이그레이션으로 추가한다.
- Private 상태에서 Cloud Run 프록시를 통해 앱 응답부터 확인한다. 토큰 없이 계정/기록 API를 호출하면 앱 수준에서 401이어야 한다. 앱에서 직접 붙이는 단계에서만 HTTPS 외부 접근을 열고 API 자체의 토큰 검증은 유지한다.
- 현재 main에는 업로드 API만 있고, 새 기기에서 내려받는 기록 복원 API는 없다. 이 상태에서는 내부 테스트만 하고, 실제 사용자에게 백업을 제공하기 전에 [로그인 FRD의 복원](../docs/specs/frd/account-login.md#5-3-복원)을 구현하거나 팀과 공개 범위를 조정한다.
- 가짜 러닝 기록으로 백업, 재시도 시 중복 방지, 재배포 후 복원, 계정 삭제를 테스트한다. Apple 탈퇴는 로그 또는 Apple 응답으로 토큰 해지도 별도로 확인한다.
- 앱 공개 직전에는 오프라인에서 기존 기기 기록이 열리는지 확인한다. Privacy Label·처리방침과 실제로 백업되는 데이터 범위도 대조한다.
- 결제 예산 알림을 만들고 Artifact Registry 이미지 정리 정책을 설정한다. 최소 인스턴스 0과 무료 요금제는 0원 보장이 아니다. DB 복구는 기존 데이터를 덮기 전에 별도 DB에서 시험한다.
