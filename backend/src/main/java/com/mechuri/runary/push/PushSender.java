package com.mechuri.runary.push;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.stream.Collectors;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import com.mechuri.runary.account.AppleTokenRevoker;
import com.nimbusds.jose.JOSEException;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.ECDSASigner;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;

import tools.jackson.databind.ObjectMapper;

/**
 * 애플에 알림을 보낸다. https://developer.apple.com/documentation/usernotifications/sending-notification-requests-to-apns
 * 알림 키(.p8)와 Key ID가 없으면 보내지 않고 지나간다(로컬 개발, 키를 넣기 전의 운영).
 * 못 보낸 알림을 다시 보내지는 않는다. 늦게 오는 것보다 안 오는 편이 낫다.
 */
@Component
public class PushSender {

    private static final Logger log = LoggerFactory.getLogger(PushSender.class);
    // 애플은 20분보다 자주 새 토큰을 만들거나 60분 넘게 쓰면 거절한다
    private static final Duration TOKEN_LIFE = Duration.ofMinutes(40);
    private static final Duration TIMEOUT = Duration.ofSeconds(4);
    private static final int BATCH = 20;
    private static final Set<String> DEAD = Set.of("Unregistered", "BadDeviceToken", "DeviceTokenNotForTopic", "ExpiredToken");

    private final HttpClient client = HttpClient.newBuilder().version(HttpClient.Version.HTTP_2).connectTimeout(TIMEOUT).build();
    private final PushDeviceRepository devices;
    private final ObjectMapper json;
    private final TransactionTemplate tx;
    private final String bundleId;
    private final String teamId;
    private final String keyId;
    private final String keyPath;
    private final String host;
    private final String sandboxHost;
    private String token;
    private Instant tokenMadeAt;

    PushSender(PushDeviceRepository devices, ObjectMapper json, PlatformTransactionManager transactions,
               @Value("${app.apple.bundle-id}") String bundleId, @Value("${app.apple.team-id}") String teamId,
               @Value("${app.apns.key-id:}") String keyId, @Value("${app.apns.private-key-path:}") String keyPath,
               @Value("${app.apns.host:https://api.push.apple.com}") String host,
               @Value("${app.apns.sandbox-host:https://api.sandbox.push.apple.com}") String sandboxHost) {
        this.devices = devices;
        this.json = json;
        this.tx = new TransactionTemplate(transactions);
        this.bundleId = bundleId;
        this.teamId = teamId;
        this.keyId = keyId;
        this.keyPath = keyPath;
        this.host = host;
        this.sandboxHost = sandboxHost;
    }

    /**
     * 거래 밖에서 부른다. 애플을 기다리는 동안 DB 연결을 잡아 두지 않는다.
     * wait가 지나면 다 보내지 못했어도 돌아간다. 남은 것은 뒤에서 이어 보내지만, Cloud Run은 응답한 뒤 CPU를 줄여서 늦거나 못 갈 수 있다.
     */
    public void send(List<Push> pushes, Duration wait) {
        if (pushes.isEmpty() || keyId.isBlank() || keyPath.isBlank()) {
            return;
        }
        Map<Long, List<String>> tokens = devices.findByAccountIdIn(pushes.stream().map(Push::accountId).collect(Collectors.toSet()))
                .stream().collect(Collectors.groupingBy(PushDevice::getAccountId, Collectors.mapping(PushDevice::getToken, Collectors.toList())));
        List<Map.Entry<Push, String>> jobs = new ArrayList<>();
        pushes.forEach(p -> tokens.getOrDefault(p.accountId(), List.of()).forEach(t -> jobs.add(Map.entry(p, t))));
        if (jobs.isEmpty()) {
            return;
        }
        String auth = token(Instant.now());
        Set<String> dead = ConcurrentHashMap.newKeySet();
        // 애플은 새 연결에서 첫 요청이 통과할 때까지 동시에 하나만 받는다. 하나를 먼저 보내고 나머지를 나눠 보낸다
        CompletableFuture<Void> all = CompletableFuture.completedFuture(null);
        for (int from = 0, size = 1; from < jobs.size(); from += size, size = BATCH) {
            List<Map.Entry<Push, String>> batch = jobs.subList(from, Math.min(from + size, jobs.size()));
            all = all.thenCompose(done -> CompletableFuture.allOf(batch.stream()
                    .map(j -> post(j.getKey(), j.getValue(), auth, dead)).toArray(CompletableFuture[]::new)));
        }
        all = all.thenRun(() -> {
            if (!dead.isEmpty()) {
                tx.executeWithoutResult(s -> devices.removeDead(new HashSet<>(dead)));
            }
        });
        try {
            all.get(wait.toMillis(), TimeUnit.MILLISECONDS);
        } catch (TimeoutException e) {
            log.warn("애플이 늦어 알림 {}개를 다 보내지 못하고 돌아갑니다", jobs.size());
        } catch (ExecutionException e) {
            log.warn("알림을 보내지 못했습니다", e.getCause());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    private CompletableFuture<Void> post(Push push, String device, String auth, Set<String> dead) {
        return request(host, push, device, auth)
                // Xcode로 바로 설치한 앱의 토큰은 개발용 서버에서만 통한다
                .thenCompose(reason -> reason.equals("BadDeviceToken") ? request(sandboxHost, push, device, auth)
                        : CompletableFuture.completedFuture(reason))
                .thenAccept(reason -> {
                    if (DEAD.contains(reason)) {
                        dead.add(device);
                    } else if (!reason.isEmpty()) {
                        log.warn("알림을 보내지 못했습니다: {}", reason);
                    }
                })
                .exceptionally(e -> {
                    log.warn("알림을 보내지 못했습니다: {}", e.toString());
                    return null;
                });
    }

    /** 보냈으면 빈 글, 아니면 애플이 알려 준 까닭. */
    private CompletableFuture<String> request(String to, Push push, String device, String auth) {
        HttpRequest.Builder request = HttpRequest.newBuilder(URI.create(to + "/3/device/" + device))
                .timeout(TIMEOUT)
                .header("authorization", "bearer " + auth)
                .header("apns-topic", bundleId)
                .header("apns-push-type", "alert")
                .header("apns-priority", push.quiet() ? "5" : "10")
                .header("apns-expiration", String.valueOf(push.expiresAt().getEpochSecond()))
                .header("apns-collapse-id", push.group())
                .POST(HttpRequest.BodyPublishers.ofString(payload(push)));
        return client.sendAsync(request.build(), HttpResponse.BodyHandlers.ofString())
                .thenApply(r -> r.statusCode() == 200 ? "" : reason(r));
    }

    private String reason(HttpResponse<String> response) {
        try {
            return json.readTree(response.body()).path("reason").asString("HTTP " + response.statusCode());
        } catch (RuntimeException e) {
            return "HTTP " + response.statusCode();
        }
    }

    String payload(Push push) {
        Map<String, Object> aps = new LinkedHashMap<>();
        aps.put("alert", Map.of("title", push.title(), "body", push.body()));
        aps.put("thread-id", push.boardId());
        aps.put("interruption-level", push.quiet() ? "passive" : "active");
        if (!push.quiet()) {
            aps.put("sound", "default");
        }
        return json.writeValueAsString(Map.of("aps", aps, "boardId", push.boardId()));
    }

    private synchronized String token(Instant now) {
        if (token == null || tokenMadeAt.plus(TOKEN_LIFE).isBefore(now)) {
            SignedJWT jwt = new SignedJWT(new JWSHeader.Builder(JWSAlgorithm.ES256).keyID(keyId).build(),
                    new JWTClaimsSet.Builder().issuer(teamId).issueTime(Date.from(now)).build());
            try {
                jwt.sign(new ECDSASigner(AppleTokenRevoker.readKey(Path.of(keyPath))));
            } catch (JOSEException e) {
                throw new IllegalStateException("알림 토큰 서명 실패", e);
            }
            token = jwt.serialize();
            tokenMadeAt = now;
        }
        return token;
    }
}
