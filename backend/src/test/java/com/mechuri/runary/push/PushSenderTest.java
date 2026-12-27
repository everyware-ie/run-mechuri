package com.mechuri.runary.push;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.BDDMockito.given;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.interfaces.ECPublicKey;
import java.security.spec.ECGenParameterSpec;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.Executors;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.PlatformTransactionManager;

import com.jayway.jsonpath.JsonPath;
import com.mechuri.runary.account.AppleTokenVerifier;
import com.mechuri.runary.account.KakaoTokenVerifier;
import com.nimbusds.jose.crypto.ECDSAVerifier;
import com.nimbusds.jwt.SignedJWT;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

import tools.jackson.databind.ObjectMapper;

// 합동 그리기 FRD §16 알림: 기기 등록과 애플에 보내는 요청. 애플 대신 이 컴퓨터의 가짜 서버가 받는다
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:push;DB_CLOSE_DELAY=-1",
        "app.jwt-secret=dGVzdC1zZWNyZXQtdGVzdC1zZWNyZXQtdGVzdC1zZWNyZXQ="
})
@AutoConfigureMockMvc
class PushSenderTest {

    record Got(String server, String device, Map<String, String> headers, String body) {}

    @Autowired MockMvc mvc;
    @Autowired PushDeviceRepository devices;
    @Autowired ObjectMapper json;
    @Autowired PlatformTransactionManager transactions;
    @MockitoBean AppleTokenVerifier apple;
    @MockitoBean KakaoTokenVerifier kakao;
    @TempDir Path dir;

    private static final Duration WAIT = Duration.ofSeconds(10);

    private volatile long slow;
    private final List<Got> got = new CopyOnWriteArrayList<>();
    private final Map<String, String> refuse = new ConcurrentHashMap<>();
    private HttpServer server;
    private KeyPair key;
    private PushSender sender;

    @BeforeEach
    void start() throws Exception {
        devices.deleteAll();
        KeyPairGenerator generator = KeyPairGenerator.getInstance("EC");
        generator.initialize(new ECGenParameterSpec("secp256r1"));
        key = generator.generateKeyPair();
        Path p8 = dir.resolve("key.p8");
        Files.writeString(p8, "-----BEGIN PRIVATE KEY-----\n" + Base64.getMimeEncoder().encodeToString(key.getPrivate().getEncoded()) + "\n-----END PRIVATE KEY-----\n");
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.setExecutor(Executors.newVirtualThreadPerTaskExecutor());
        server.createContext("/live/", e -> answer("live", e));
        server.createContext("/sandbox/", e -> answer("sandbox", e));
        server.start();
        String host = "http://127.0.0.1:" + server.getAddress().getPort();
        sender = new PushSender(devices, json, transactions, "com.mechuri.runmechuri", "TEAM", "KEYID", p8.toString(), host + "/live", host + "/sandbox");
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    private void answer(String name, HttpExchange e) throws IOException {
        try {
            Thread.sleep(slow);
        } catch (InterruptedException x) {
            Thread.currentThread().interrupt();
        }
        String path = e.getRequestURI().getPath();
        String device = path.substring(path.lastIndexOf('/') + 1);
        Map<String, String> headers = new ConcurrentHashMap<>();
        e.getRequestHeaders().forEach((k, v) -> headers.put(k.toLowerCase(), v.getFirst()));
        got.add(new Got(name, device, headers, new String(e.getRequestBody().readAllBytes(), StandardCharsets.UTF_8)));
        String reason = refuse.get(name + ":" + device);
        byte[] body = reason == null ? new byte[0] : ("{\"reason\":\"" + reason + "\"}").getBytes(StandardCharsets.UTF_8);
        e.sendResponseHeaders(reason == null ? 200 : 400, body.length == 0 ? -1 : body.length);
        e.getResponseBody().write(body);
        e.close();
    }

    private static String device(int n) {
        return String.format("%064x", n);
    }

    private static Push push(long to, boolean quiet) {
        return new Push(to, "민준님이 러닝을 올렸어요", "한강 러너들 · 3명 올림", "board-1", "board-1-100", quiet, Instant.ofEpochSecond(2_000_000_000L));
    }

    @Test
    void 받는_사람의_모든_기기에_애플이_정한_모양으로_보낸다() throws Exception {
        devices.save(new PushDevice(device(1), 1L));
        devices.save(new PushDevice(device(2), 1L));
        devices.save(new PushDevice(device(3), 2L));
        sender.send(List.of(push(1, false)), WAIT);
        assertThat(got).extracting(Got::device).containsExactlyInAnyOrder(device(1), device(2));
        Got first = got.getFirst();
        assertThat(first.server()).isEqualTo("live");
        assertThat(first.headers()).containsEntry("apns-topic", "com.mechuri.runmechuri").containsEntry("apns-push-type", "alert")
                .containsEntry("apns-priority", "10").containsEntry("apns-expiration", "2000000000").containsEntry("apns-collapse-id", "board-1-100");
        SignedJWT jwt = SignedJWT.parse(first.headers().get("authorization").replace("bearer ", ""));
        assertThat(jwt.verify(new ECDSAVerifier((ECPublicKey) key.getPublic()))).isTrue();
        assertThat(jwt.getHeader().getKeyID()).isEqualTo("KEYID");
        assertThat(jwt.getJWTClaimsSet().getIssuer()).isEqualTo("TEAM");
        assertThat(JsonPath.<String>read(first.body(), "$.aps.alert.title")).isEqualTo("민준님이 러닝을 올렸어요");
        assertThat(JsonPath.<String>read(first.body(), "$.aps.sound")).isEqualTo("default");
        assertThat(JsonPath.<String>read(first.body(), "$.boardId")).isEqualTo("board-1");
    }

    @Test
    void 조용한_알림에는_소리가_없다() {
        devices.save(new PushDevice(device(1), 1L));
        sender.send(List.of(push(1, true)), WAIT);
        assertThat(got.getFirst().body()).contains("\"passive\"").doesNotContain("sound");
        assertThat(got.getFirst().headers()).containsEntry("apns-priority", "5");
    }

    @Test
    void 개발용_토큰은_개발용_서버로_다시_보내고_죽은_토큰은_지운다() {
        for (int i = 1; i <= 4; i++) {
            devices.save(new PushDevice(device(i), 1L));
        }
        refuse.put("live:" + device(2), "BadDeviceToken");
        refuse.put("live:" + device(3), "BadDeviceToken");
        refuse.put("sandbox:" + device(3), "BadDeviceToken");
        refuse.put("live:" + device(4), "TooManyRequests");
        sender.send(List.of(push(1, false)), WAIT);
        assertThat(got).filteredOn(g -> g.server().equals("sandbox")).extracting(Got::device).containsExactlyInAnyOrder(device(2), device(3));
        assertThat(devices.findAll()).extracting(PushDevice::getToken).containsExactlyInAnyOrder(device(1), device(2), device(4));
    }

    @Test
    void 많아도_한_번씩_모두_보낸다() {
        for (int i = 1; i <= 45; i++) {
            devices.save(new PushDevice(device(i), (long) i));
        }
        sender.send(java.util.stream.LongStream.rangeClosed(1, 45).mapToObj(i -> push(i, false)).toList(), WAIT);
        assertThat(got).extracting(Got::device).doesNotHaveDuplicates().hasSize(45);
    }

    @Test
    void 키가_없거나_애플에_닿지_않아도_오류를_내지_않는다() {
        devices.save(new PushDevice(device(1), 1L));
        new PushSender(devices, json, transactions, "b", "t", "", "", "http://127.0.0.1:1", "http://127.0.0.1:1").send(List.of(push(1, false)), WAIT);
        assertThat(got).isEmpty();
        server.stop(0);
        sender.send(List.of(push(1, false)), WAIT);
        assertThat(devices.count()).isEqualTo(1);
    }

    @Test
    void 기기는_마지막에_로그인한_계정의_것이고_로그아웃과_탈퇴로_지워진다() throws Exception {
        String a = login("push-a"), b = login("push-b");
        mvc.perform(put("/me/device").contentType(MediaType.APPLICATION_JSON).content("{\"token\":\"" + device(7) + "\"}")).andExpect(status().isUnauthorized());
        device(put("/me/device"), a, device(7), 204);
        device(put("/me/device"), b, device(7).toUpperCase(), 204);
        assertThat(devices.count()).isEqualTo(1);
        // 앞 계정의 로그아웃이 늦게 와도 지금 계정의 것은 남는다
        device(delete("/me/device"), a, device(7), 204);
        assertThat(devices.count()).isEqualTo(1);
        device(delete("/me/device"), b, device(7), 204);
        assertThat(devices.count()).isZero();
        device(put("/me/device"), a, "이상한 값", 400);
        device(put("/me/device"), a, device(8), 204);
        mvc.perform(delete("/me").header("Authorization", "Bearer " + a)).andExpect(status().isNoContent());
        assertThat(devices.count()).isZero();
        device(put("/me/device"), a, device(8), 401);
    }

    private void device(org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder request, String who, String token, int expected) throws Exception {
        mvc.perform(request.header("Authorization", "Bearer " + who).contentType(MediaType.APPLICATION_JSON).content("{\"token\":\"" + token + "\"}"))
                .andExpect(status().is(expected));
    }

    private String login(String user) throws Exception {
        given(apple.verify(user)).willReturn(user);
        return JsonPath.read(mvc.perform(post("/auth/apple").contentType(MediaType.APPLICATION_JSON)
                .content("{\"identityToken\":\"" + user + "\"}")).andReturn().getResponse().getContentAsString(), "$.token");
    }

    @Test
    void 애플이_늦으면_정한_만큼만_기다리고_나머지는_뒤에서_보낸다() throws Exception {
        for (int i = 1; i <= 3; i++) {
            devices.save(new PushDevice(device(i), 1L));
        }
        slow = 700;
        long started = System.nanoTime();
        sender.send(List.of(push(1, false)), Duration.ofMillis(200));
        assertThat(Duration.ofNanos(System.nanoTime() - started)).isLessThan(Duration.ofMillis(650));
        for (int i = 0; i < 60 && got.size() < 3; i++) {
            Thread.sleep(50);
        }
        assertThat(got).extracting(Got::device).containsExactlyInAnyOrder(device(1), device(2), device(3));
    }
}
