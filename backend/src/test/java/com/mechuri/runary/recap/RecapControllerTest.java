package com.mechuri.runary.recap;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.BDDMockito.given;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.Base64;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import com.jayway.jsonpath.JsonPath;
import com.mechuri.runary.account.AppleTokenRevoker;
import com.mechuri.runary.account.AppleTokenVerifier;
import com.mechuri.runary.account.KakaoTokenVerifier;

// 리캡 FRD §8 서버에 저장하는 것
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:recap;DB_CLOSE_DELAY=-1",
        "app.jwt-secret=dGVzdC1zZWNyZXQtdGVzdC1zZWNyZXQtdGVzdC1zZWNyZXQ="
})
@AutoConfigureMockMvc
class RecapControllerTest {

    private static final String RUN = """
            {"startedAt":1771000000,"distanceMeters":15200,"durationSeconds":5746,"isIndoor":false,
             "points":[{"latitude":37.5,"longitude":127.0,"time":1771000001}],"heartRates":[1,2]}
            """;

    @Autowired MockMvc mvc;
    @Autowired RecapRunRepository runs;
    @Autowired RecapEventRepository events;
    @MockitoBean AppleTokenVerifier apple;
    @MockitoBean KakaoTokenVerifier kakao;
    @MockitoBean AppleTokenRevoker revoker;

    private String login(String appleUserId) throws Exception {
        given(apple.verify(appleUserId)).willReturn(appleUserId);
        String body = mvc.perform(post("/auth/apple").contentType(MediaType.APPLICATION_JSON)
                .content("{\"identityToken\":\"" + appleUserId + "\"}")).andReturn().getResponse().getContentAsString();
        return JsonPath.read(body, "$.token");
    }

    private long accountId(String token) {
        return Long.parseLong(JsonPath.read(new String(Base64.getUrlDecoder().decode(token.split("\\.")[1])), "$.sub"));
    }

    private ResultActions upload(String token, String healthId, String body) throws Exception {
        return mvc.perform(put("/me/recap/runs/" + healthId).header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private ResultActions event(String token, String body) throws Exception {
        return mvc.perform(post("/me/recap/events").header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON).content(body));
    }

    @Test
    void 같은_기록을_여러_번_올려도_한_건만_남고_계정마다_따로_보관한다() throws Exception {
        String a = login("recap-1");
        String b = login("recap-2");
        upload(a, "HK-1", RUN).andExpect(status().isNoContent());
        upload(a, "HK-1", RUN).andExpect(status().isNoContent());
        upload(a, "HK-2", RUN.replace("15200", "null").replace("false", "true").replaceAll("\\[\\{.*?\\}\\]", "[]"))
                .andExpect(status().isNoContent());
        assertThat(runs.countByAccountId(accountId(a))).isEqualTo(2);
        assertThat(runs.countByAccountId(accountId(b))).isZero();
        String payload = runs.findByAccountIdAndHealthId(accountId(a), "HK-1").orElseThrow().getPayload();
        assertThat(payload).contains("\"points\"", "15200").doesNotContain("heartRates");
    }

    @Test
    void 경로_없이_오면_거부하고_토큰_없이는_올릴_수_없다() throws Exception {
        String token = login("recap-3");
        upload(token, "HK-3", "{\"startedAt\":1,\"durationSeconds\":1,\"isIndoor\":true}").andExpect(status().isBadRequest());
        mvc.perform(put("/me/recap/runs/x").contentType(MediaType.APPLICATION_JSON).content(RUN)).andExpect(status().isUnauthorized());
    }

    @Test
    void 리캡_생성과_공유_창_연_카드를_남기고_모르는_카드는_거부한다() throws Exception {
        String token = login("recap-4");
        event(token, "{\"kind\":\"CREATED\"}").andExpect(status().isNoContent());
        event(token, "{\"kind\":\"SHARE_OPENED\",\"card\":\"route\"}").andExpect(status().isNoContent());
        event(token, "{\"kind\":\"SHARE_OPENED\",\"card\":\"nope\"}").andExpect(status().isBadRequest());
        event(token, "{\"kind\":\"SHARE_OPENED\"}").andExpect(status().isBadRequest());
        event(token, "{\"kind\":\"CREATED\",\"card\":\"route\"}").andExpect(status().isBadRequest());
        assertThat(events.findByAccountId(accountId(token))).extracting(RecapEvent::getKind, RecapEvent::getCard)
                .containsExactlyInAnyOrder(
                        org.assertj.core.groups.Tuple.tuple(RecapEvent.Kind.CREATED, null),
                        org.assertj.core.groups.Tuple.tuple(RecapEvent.Kind.SHARE_OPENED, "route"));
    }

    @Test
    void 탈퇴하면_리캡_기록과_이벤트가_지워진다() throws Exception {
        String token = login("recap-5");
        long id = accountId(token);
        upload(token, "HK-5", RUN).andExpect(status().isNoContent());
        event(token, "{\"kind\":\"CREATED\"}").andExpect(status().isNoContent());
        mvc.perform(delete("/me").header("Authorization", "Bearer " + token)).andExpect(status().isNoContent());
        assertThat(runs.countByAccountId(id)).isZero();
        assertThat(events.findByAccountId(id)).isEmpty();
    }
}
