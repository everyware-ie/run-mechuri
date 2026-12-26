package com.mechuri.runary.drawing;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.BDDMockito.given;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import com.jayway.jsonpath.JsonPath;
import com.mechuri.runary.account.AppleTokenVerifier;
import com.mechuri.runary.account.KakaoTokenVerifier;

// 합동 그리기 FRD §2 만들기, §3 참여, §5 칸 채우기, §7 바꾸기와 빼기, §8 마감, §10 신고와 숨기기
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:drawing;DB_CLOSE_DELAY=-1",
        "app.jwt-secret=dGVzdC1zZWNyZXQtdGVzdC1zZWNyZXQtdGVzdC1zZWNyZXQ=",
        "app.photo-dir=build/test-photos",
        "spring.jpa.properties.hibernate.generate_statistics=true"
})
@AutoConfigureMockMvc
class DrawingControllerTest {

    private static final byte[] JPEG = {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE0, 1, 2, 3};

    @Autowired MockMvc mvc;
    @Autowired BoardRepository boards;
    @Autowired DrawingService service;
    @MockitoBean AppleTokenVerifier apple;
    @MockitoBean KakaoTokenVerifier kakao;

    private String login(String user) throws Exception {
        given(apple.verify(user)).willReturn(user);
        String body = mvc.perform(post("/auth/apple").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"identityToken\":\"" + user + "\"}"))
                .andReturn().getResponse().getContentAsString();
        return JsonPath.read(body, "$.token");
    }

    private static String bearer(String token) {
        return "Bearer " + token;
    }

    private String newBoard(String token, String layout) throws Exception {
        String body = mvc.perform(post("/boards").header("Authorization", bearer(token))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"layout\":\"" + layout + "\"}"))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        return JsonPath.read(body, "$.id");
    }

    private static String cell(String name, String background) {
        long now = System.currentTimeMillis() / 1000;
        String crop = background.equals("photo") ? ",\"cropX\":0.4,\"cropY\":0.6" : "";
        return "{\"name\":\"" + name + "\",\"background\":\"" + background + "\"" + crop
                + ",\"record\":{\"startedAt\":" + now + ",\"durationSeconds\":1700,\"distanceMeters\":5230,"
                + "\"points\":[{\"latitude\":37.5,\"longitude\":127.0},{\"latitude\":37.51,\"longitude\":127.01}]}}";
    }

    private ResultActions fill(String token, String board, int slot, String body) throws Exception {
        return mvc.perform(put("/boards/" + board + "/cells/" + slot).header("Authorization", bearer(token))
                .contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private void join(String token, String board) throws Exception {
        mvc.perform(post("/boards/" + board + "/join").header("Authorization", bearer(token)))
                .andExpect(status().isNoContent());
    }

    @Test
    void 만들면_칸은_비어_있고_새로_채울_칸_하나만_보이며_만든_사람이_참여한다() throws Exception {
        String a = login("d-create");
        String board = newBoard(a, "ROWS_4");
        mvc.perform(get("/boards/" + board).header("Authorization", bearer(a)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.layout").value("ROWS_4"))
                .andExpect(jsonPath("$.filled").value(0))
                .andExpect(jsonPath("$.members").value(1))
                .andExpect(jsonPath("$.slots").value(1))
                .andExpect(jsonPath("$.closed").value(false))
                .andExpect(jsonPath("$.cells.length()").value(0));
        mvc.perform(get("/boards/current").header("Authorization", bearer(a)))
                .andExpect(jsonPath("$[0].id").value(board));
    }

    @Test
    void 참여하지_않은_사람은_판을_볼_수_없고_미리보기는_볼_수_있다() throws Exception {
        String a = login("d-member-a");
        String b = login("d-member-b");
        String board = newBoard(a, "ROWS_4");
        mvc.perform(get("/boards/" + board).header("Authorization", bearer(b)))
                .andExpect(status().isForbidden());
        mvc.perform(get("/boards/" + board + "/preview").header("Authorization", bearer(b)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.member").value(false))
                .andExpect(jsonPath("$.full").value(false));
        join(b, board);
        mvc.perform(get("/boards/" + board).header("Authorization", bearer(b))).andExpect(status().isOk());
    }

    @Test
    void 한_사람은_한_칸만_채우고_이미_찬_칸은_채울_수_없다() throws Exception {
        String a = login("d-slot-a");
        String b = login("d-slot-b");
        String board = newBoard(a, "ROWS_4");
        join(b, board);
        fill(a, board, 0, cell("지응", "default-1")).andExpect(status().isOk())
                .andExpect(jsonPath("$.filled").value(1));
        fill(a, board, 1, cell("지응", "default-1")).andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("ALREADY_HAS_CELL"));
        // 칸은 고르지 않는다. 같은 번호를 보내도 다음 칸(1)이 배정된다
        fill(b, board, 0, cell("민", "default-2")).andExpect(status().isOk())
                .andExpect(jsonPath("$.cells[1].slot").value(1)).andExpect(jsonPath("$.cells[1].mine").value(true));
    }

    @Test
    void 새로_채우는_칸은_올린_순서대로_위에서부터_배정되고_그_아래에_빈_칸_하나가_보인다() throws Exception {
        String a = login("d-next-a");
        String b = login("d-next-b");
        String c = login("d-next-c");
        String board = newBoard(a, "ROWS_4");
        join(b, board);
        join(c, board);
        // 먼저 올린 사람이 위다. 보낸 칸 번호(5, 7)와 상관없이 0, 1이 배정된다
        fill(b, board, 5, cell("민", "default-2")).andExpect(status().isOk())
                .andExpect(jsonPath("$.cells[0].slot").value(0)).andExpect(jsonPath("$.cells[0].mine").value(true))
                .andExpect(jsonPath("$.slots").value(2));
        fill(c, board, 7, cell("서", "default-3")).andExpect(status().isOk())
                .andExpect(jsonPath("$.cells[1].slot").value(1)).andExpect(jsonPath("$.cells[1].mine").value(true))
                .andExpect(jsonPath("$.slots").value(3));
        // 이미 채운 내 칸은 번호 그대로 바꿀 수 있다
        fill(b, board, 0, cell("민바뀜", "default-4")).andExpect(status().isOk());
    }

    @Test
    void 경로_스타일은_저장되고_생략하면_기본이며_모르는_값은_받지_않는다() throws Exception {
        String a = login("d-style-a");
        String b = login("d-style-b");
        String board = newBoard(a, "ROWS_4");
        join(b, board);
        fill(a, board, 0, cell("지응", "default-1")).andExpect(status().isOk())
                .andExpect(jsonPath("$.cells[0].routeStyle").value("plain"));
        String neon = cell("민", "default-2").replaceFirst("\\{", "{\"routeStyle\":\"neon\",");
        fill(b, board, 1, neon).andExpect(status().isOk())
                .andExpect(jsonPath("$.cells[1].routeStyle").value("neon"));
        String bad = cell("민", "default-2").replaceFirst("\\{", "{\"routeStyle\":\"rainbow\",");
        fill(b, board, 1, bad).andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("INVALID_ROUTE_STYLE"));
    }

    @Test
    void 한_줄_글과_경로_크기와_항목은_저장되고_생략하면_기본값이다() throws Exception {
        String a = login("d-stat-a");
        String b = login("d-stat-b");
        String board = newBoard(a, "ROWS_4");
        join(b, board);
        fill(a, board, 0, cell("지응", "default-1")).andExpect(status().isOk())
                .andExpect(jsonPath("$.cells[0].caption").doesNotExist())
                .andExpect(jsonPath("$.cells[0].routeScale").value(0.8))
                .andExpect(jsonPath("$.cells[0].showTime").value(true))
                .andExpect(jsonPath("$.cells[0].showPace").value(false));
        String custom = cell("민", "default-2").replaceFirst("\\{",
                "{\"caption\":\"  새벽 한강 다녀옴 \",\"routeScale\":0.55,\"showTime\":false,\"showPace\":true,");
        fill(b, board, 1, custom).andExpect(status().isOk());
        // 다른 사람 폰에서도 같은 값으로 보인다. 글의 앞뒤 공백은 걷는다
        mvc.perform(get("/boards/" + board).header("Authorization", bearer(a)))
                .andExpect(jsonPath("$.cells[1].caption").value("새벽 한강 다녀옴"))
                .andExpect(jsonPath("$.cells[1].routeScale").value(0.55))
                .andExpect(jsonPath("$.cells[1].showTime").value(false))
                .andExpect(jsonPath("$.cells[1].showPace").value(true));
    }

    @Test
    void 너무_긴_글과_범위_밖의_경로_크기는_받지_않는다() throws Exception {
        String a = login("d-stat-bad");
        String board = newBoard(a, "ROWS_4");
        String longCaption = cell("지응", "default-1").replaceFirst("\\{", "{\"caption\":\"" + "가".repeat(21) + "\",");
        String tooBig = cell("지응", "default-1").replaceFirst("\\{", "{\"routeScale\":1.5,");
        String tooSmall = cell("지응", "default-1").replaceFirst("\\{", "{\"routeScale\":0.1,");
        fill(a, board, 0, longCaption).andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("INVALID_CAPTION"));
        fill(a, board, 0, tooBig).andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("INVALID_ROUTE_SCALE"));
        fill(a, board, 0, tooSmall).andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("INVALID_ROUTE_SCALE"));
        String exact = cell("지응", "default-1").replaceFirst("\\{", "{\"caption\":\"" + "가".repeat(20) + "\",");
        fill(a, board, 0, exact).andExpect(status().isOk());
    }

    @Test
    void 정해지지_않은_배치로는_판을_만들_수_없다() throws Exception {
        String a = login("d-layout-bad");
        mvc.perform(post("/boards").header("Authorization", bearer(a)).contentType("application/json")
                        .content("{\"layout\":\"GRID_2X2\"}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void 이번_주_밖의_기록과_잘못된_값은_받지_않는다() throws Exception {
        String a = login("d-invalid");
        String board = newBoard(a, "ROWS_4");
        String old = cell("지응", "default-1").replaceFirst("\"startedAt\":\\d+", "\"startedAt\":1600000000");
        fill(a, board, 0, old).andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("OUT_OF_WEEK"));
        fill(a, board, 0, cell("열한글자이상이름입니다만", "default-1")).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("INVALID_NAME"));
        fill(a, board, 0, cell("지응", "default-9")).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("INVALID_BACKGROUND"));
    }

    @Test
    void 내_칸은_마감_전까지_언제든_바꿀_수_있다() throws Exception {
        String[] t = new String[4];
        for (int i = 0; i < 4; i++) {
            t[i] = login("d-lock-" + i);
        }
        String board = newBoard(t[0], "ROWS_4");
        for (int i = 1; i < 4; i++) {
            join(t[i], board);
        }
        fill(t[0], board, 0, cell("가", "default-1")).andExpect(status().isOk());
        for (int i = 1; i < 4; i++) {
            fill(t[i], board, i, cell("사람" + i, "default-3")).andExpect(status().isOk());
        }
        // 모두 채운 뒤에도 바꿀 수 있다
        fill(t[0], board, 0, cell("바뀜", "default-2")).andExpect(status().isOk())
                .andExpect(jsonPath("$.cells[0].name").value("바뀜"));
        // 빼면 그 칸이 비고, 다시 채울 수 있다
        mvc.perform(delete("/boards/" + board + "/cells/3").header("Authorization", bearer(t[3])))
                .andExpect(status().isNoContent());
        fill(t[3], board, 3, cell("다시", "default-5")).andExpect(status().isOk());
    }

    @Test
    void 칸은_채울_때마다_하나씩_늘고_10칸까지다() throws Exception {
        String owner = login("d-slots-0");
        String board = newBoard(owner, "ROWS_4");
        // 아무도 안 채웠으면 새로 채울 빈 칸 하나만 보인다
        mvc.perform(get("/boards/" + board).header("Authorization", bearer(owner)))
                .andExpect(jsonPath("$.members").value(1)).andExpect(jsonPath("$.slots").value(1));
        String[] t = new String[10];
        t[0] = owner;
        for (int i = 1; i < 10; i++) {
            t[i] = login("d-slots-" + i);
            join(t[i], board);
        }
        mvc.perform(get("/boards/" + board).header("Authorization", bearer(owner)))
                .andExpect(jsonPath("$.members").value(10)).andExpect(jsonPath("$.slots").value(1));
        // 10명이 다 차면 더 들어올 수 없다
        String late = login("d-slots-late");
        mvc.perform(post("/boards/" + board + "/join").header("Authorization", bearer(late)))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.error").value("FULL"));
        mvc.perform(get("/boards/" + board + "/preview").header("Authorization", bearer(late)))
                .andExpect(jsonPath("$.full").value(true)).andExpect(jsonPath("$.members").value(10));
        // 채울 때마다 칸이 하나씩 늘고, 10칸이 다 차면 빈 칸은 더 보이지 않는다
        for (int i = 0; i < 10; i++) {
            fill(t[i], board, i, cell("러너" + i, "default-1")).andExpect(status().isOk())
                    .andExpect(jsonPath("$.slots").value(Math.min(10, i + 2)));
        }
        fill(t[1], board, 10, cell("범위밖", "default-1")).andExpect(status().isBadRequest());
    }

    @Test
    void 마감된_판은_올릴_수_없지만_뺄_수_있다() throws Exception {
        String a = login("d-closed");
        String board = newBoard(a, "ROWS_4");
        fill(a, board, 0, cell("지응", "default-1")).andExpect(status().isOk());
        Board b = boards.findById(board).orElseThrow();
        b.setPeriod(Board.sundayOf(LocalDate.now(Board.KST)).minusDays(14), Board.sundayOf(LocalDate.now(Board.KST)).minusDays(8));
        boards.save(b);
        mvc.perform(get("/boards/" + board).header("Authorization", bearer(a)))
                .andExpect(jsonPath("$.closed").value(true));
        fill(a, board, 0, cell("지응", "default-2")).andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("CLOSED"));
        mvc.perform(delete("/boards/" + board + "/cells/0").header("Authorization", bearer(a)))
                .andExpect(status().isNoContent());
    }

    @Test
    void 사진은_참여한_사람만_받고_사진이_아닌_파일은_거절한다() throws Exception {
        String a = login("d-photo-a");
        String b = login("d-photo-b");
        String outsider = login("d-photo-c");
        String board = newBoard(a, "ROWS_4");
        join(b, board);
        fill(a, board, 0, cell("지응", "photo")).andExpect(status().isOk());
        mvc.perform(put("/boards/" + board + "/cells/0/photo").header("Authorization", bearer(a))
                        .contentType(MediaType.TEXT_PLAIN).content("not an image"))
                .andExpect(status().isBadRequest());
        mvc.perform(put("/boards/" + board + "/cells/0/photo").header("Authorization", bearer(a))
                        .contentType(MediaType.IMAGE_JPEG).content(JPEG))
                .andExpect(status().isNoContent());
        String seen = mvc.perform(get("/boards/" + board).header("Authorization", bearer(b)))
                .andExpect(jsonPath("$.cells[0].cropX").value(0.4)).andReturn().getResponse().getContentAsString();
        String photoUrl = JsonPath.read(seen, "$.cells[0].photoUrl");
        assertThat(photoUrl).matches("/boards/" + board + "/cells/0/photo\\?v=[0-9a-f]{8}");
        mvc.perform(get(photoUrl).header("Authorization", bearer(b)))
                .andExpect(status().isOk()).andExpect(content().contentType(MediaType.IMAGE_JPEG))
                .andExpect(content().bytes(JPEG));
        // 사진을 바꾸면 주소도 바뀐다. 앱은 주소로 사진을 기억한다
        mvc.perform(put("/boards/" + board + "/cells/0/photo").header("Authorization", bearer(a))
                        .contentType(MediaType.IMAGE_JPEG).content(JPEG))
                .andExpect(status().isNoContent());
        String again = mvc.perform(get("/boards/" + board).header("Authorization", bearer(b))).andReturn().getResponse().getContentAsString();
        assertThat(JsonPath.<String>read(again, "$.cells[0].photoUrl")).isNotEqualTo(photoUrl);
        mvc.perform(get("/boards/" + board + "/cells/0/photo").header("Authorization", bearer(outsider)))
                .andExpect(status().isForbidden());
        // 남의 칸에는 사진을 올릴 수 없다
        mvc.perform(put("/boards/" + board + "/cells/0/photo").header("Authorization", bearer(b))
                        .contentType(MediaType.IMAGE_JPEG).content(JPEG))
                .andExpect(status().isNotFound());
        // 기본 배경으로 바꾸면 사진이 지워진다
        fill(a, board, 0, cell("지응", "default-1")).andExpect(status().isOk());
        mvc.perform(get("/boards/" + board + "/cells/0/photo").header("Authorization", bearer(b)))
                .andExpect(status().isNotFound());
    }

    @Test
    void 신고는_사유를_받고_내_칸은_신고할_수_없다_숨긴_칸은_내용이_빠진다() throws Exception {
        String a = login("d-report-a");
        String b = login("d-report-b");
        String board = newBoard(a, "ROWS_4");
        join(b, board);
        fill(a, board, 0, cell("지응", "default-1")).andExpect(status().isOk());
        String url = "/boards/" + board + "/cells/0/report";
        mvc.perform(post(url).header("Authorization", bearer(b)).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reason\":\"NOPE\"}"))
                .andExpect(status().isBadRequest());
        mvc.perform(post(url).header("Authorization", bearer(a)).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reason\":\"OTHER\"}"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("OWN_CELL"));
        mvc.perform(post(url).header("Authorization", bearer(b)).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reason\":\"INAPPROPRIATE\"}"))
                .andExpect(status().isNoContent());

        mvc.perform(post("/boards/" + board + "/cells/0/hide").header("Authorization", bearer(b))).andExpect(status().isNoContent());
        mvc.perform(get("/boards/" + board).header("Authorization", bearer(b)))
                .andExpect(jsonPath("$.cells[0].hidden").value(true))
                .andExpect(jsonPath("$.cells[0].name").doesNotExist());
        mvc.perform(delete("/boards/" + board + "/cells/0/hide").header("Authorization", bearer(b))).andExpect(status().isNoContent());
        mvc.perform(get("/boards/" + board).header("Authorization", bearer(b)))
                .andExpect(jsonPath("$.cells[0].name").value("지응"));
    }

    @Test
    void 탈퇴하면_내_칸이_지워진다() throws Exception {
        String a = login("d-withdraw-a");
        String b = login("d-withdraw-b");
        String board = newBoard(a, "ROWS_4");
        join(b, board);
        fill(a, board, 0, cell("지응", "default-1")).andExpect(status().isOk());
        fill(b, board, 1, cell("민", "default-2")).andExpect(status().isOk());
        mvc.perform(delete("/me").header("Authorization", bearer(a))).andExpect(status().isNoContent());
        mvc.perform(get("/boards/" + board).header("Authorization", bearer(b)))
                .andExpect(jsonPath("$.filled").value(1))
                .andExpect(jsonPath("$.cells[0].name").value("민"));
    }

    @Test
    void 끝난_지_오래된_판도_계속_보관한다() throws Exception {
        String a = login("d-keep");
        String board = newBoard(a, "ROWS_4");
        fill(a, board, 0, cell("지응", "default-1")).andExpect(status().isOk());
        Board b = boards.findById(board).orElseThrow();
        b.setPeriod(b.getStartDate().minusYears(1), b.getEndDate().minusYears(1));
        boards.save(b);

        service.purgeAbandoned();

        mvc.perform(get("/boards/" + board).header("Authorization", bearer(a)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.closed").value(true))
                .andExpect(jsonPath("$.cells[0].name").value("지응"));
    }

    @Test
    void 아무도_남지_않은_판만_지운다() throws Exception {
        String a = login("d-last-a");
        String b = login("d-last-b");
        String board = newBoard(a, "ROWS_4");
        join(b, board);
        fill(a, board, 0, cell("지응", "default-1")).andExpect(status().isOk());

        mvc.perform(delete("/me").header("Authorization", bearer(a))).andExpect(status().isNoContent());
        service.purgeAbandoned();
        assertThat(boards.findById(board)).isPresent();

        mvc.perform(delete("/me").header("Authorization", bearer(b))).andExpect(status().isNoContent());
        service.purgeAbandoned();
        assertThat(boards.findById(board)).isEmpty();
    }

    @Test
    void 이번_주_목록은_내가_참여한_것만_칸과_인원과_숨김을_담아_준다() throws Exception {
        String a = login("d-list-a");
        String b = login("d-list-b");
        String first = newBoard(a, "ROWS_4");
        join(b, first);
        fill(b, first, 0, cell("민준", "default-1")).andExpect(status().isOk());
        fill(a, first, 0, cell("지응", "default-2")).andExpect(status().isOk());
        String second = newBoard(a, "ROWS_4");
        String lastWeek = newBoard(a, "ROWS_4");
        Board old = boards.findById(lastWeek).orElseThrow();
        old.setPeriod(Board.sundayOf(LocalDate.now(Board.KST)).minusDays(7), Board.sundayOf(LocalDate.now(Board.KST)).minusDays(1));
        boards.save(old);
        String othersOnly = newBoard(b, "ROWS_4");
        mvc.perform(post("/boards/" + first + "/cells/0/hide").header("Authorization", bearer(a)))
                .andExpect(status().isNoContent());

        String body = mvc.perform(get("/boards/current").header("Authorization", bearer(a)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        java.util.List<String> ids = JsonPath.read(body, "$[*].id");
        assertThat(ids).containsExactlyInAnyOrder(first, second).doesNotContain(lastWeek, othersOnly);
        assertThat((Integer) of(body, first, "members")).isEqualTo(2);
        assertThat((Integer) of(body, first, "filled")).isEqualTo(2);
        assertThat((Integer) of(body, first, "slots")).isEqualTo(3);
        // 숨긴 사람(b)의 칸은 내용 없이, 내 칸은 그대로 온다
        assertThat((Boolean) of(body, first, "cells[0].hidden")).isTrue();
        assertThat((String) of(body, first, "cells[1].name")).isEqualTo("지응");
        assertThat((Integer) of(body, second, "members")).isEqualTo(1);
        assertThat((java.util.List<?>) of(body, second, "cells")).isEmpty();
    }

    @Test
    void 이번_주_목록의_DB_조회_횟수는_참여한_개수와_상관없다() throws Exception {
        String a = login("d-n1-a");
        String b = login("d-n1-b");
        String one = newBoard(a, "ROWS_4");
        join(b, one);
        fill(b, one, 0, cell("민준", "default-1")).andExpect(status().isOk());
        long withOne = statementsFor(a);

        for (int i = 0; i < 3; i++) {
            String more = newBoard(a, "ROWS_4");
            join(b, more);
            fill(b, more, 0, cell("민준", "default-1")).andExpect(status().isOk());
        }
        long withFour = statementsFor(a);

        assertThat(withFour).isEqualTo(withOne);
    }

    /** 목록 응답에서 id가 같은 항목의 값 하나. */
    private static Object of(String body, String id, String path) {
        net.minidev.json.JSONArray hits = JsonPath.read(body, "$[?(@.id=='" + id + "')]." + path);
        return hits.get(0);
    }

    @Autowired jakarta.persistence.EntityManagerFactory emf;

    /** `/boards/current` 한 번에 DB로 나간 SQL 수. */
    private long statementsFor(String token) throws Exception {
        org.hibernate.stat.Statistics stats = emf.unwrap(org.hibernate.SessionFactory.class).getStatistics();
        stats.clear();
        mvc.perform(get("/boards/current").header("Authorization", bearer(token))).andExpect(status().isOk());
        return stats.getPrepareStatementCount();
    }

    private String stage(String token, String board) throws Exception {
        return JsonPath.read(mvc.perform(post("/boards/" + board + "/photos").header("Authorization", bearer(token))
                        .contentType(MediaType.IMAGE_JPEG).content(JPEG))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString(), "$.key");
    }

    private static String photoCell(String name, String key) {
        return cell(name, "photo").replaceFirst("\\{", "{\"photoKey\":\"" + key + "\",");
    }

    private static long files(String board) throws Exception {
        java.nio.file.Path dir = java.nio.file.Path.of("build/test-photos", board);
        if (!java.nio.file.Files.exists(dir)) {
            return 0;
        }
        try (var all = java.nio.file.Files.list(dir)) {
            return all.count();
        }
    }

    @Test
    void 사진을_먼저_받아_두고_칸과_함께_한_번에_바꾼다() throws Exception {
        String a = login("d-stage-a");
        String b = login("d-stage-b");
        String board = newBoard(a, "ROWS_4");
        join(b, board);
        String first = stage(a, board);
        // 받아 두기만 한 것은 친구에게 보이지 않는다
        mvc.perform(get("/boards/" + board).header("Authorization", bearer(b))).andExpect(jsonPath("$.filled").value(0));
        fill(a, board, 0, photoCell("지응", first)).andExpect(status().isOk());
        String url = JsonPath.read(mvc.perform(get("/boards/" + board).header("Authorization", bearer(b))).andReturn().getResponse().getContentAsString(), "$.cells[0].photoUrl");
        mvc.perform(get(url).header("Authorization", bearer(b))).andExpect(status().isOk()).andExpect(content().bytes(JPEG));

        // 다른 사진을 받아 둔 채 멈춰도 친구가 보는 모습은 그대로다
        stage(a, board);
        String second = stage(a, board);
        assertThat(files(board)).isEqualTo(2);
        mvc.perform(get("/boards/" + board).header("Authorization", bearer(b))).andExpect(jsonPath("$.cells[0].photoUrl").value(url));
        mvc.perform(get(url).header("Authorization", bearer(b))).andExpect(status().isOk());
        fill(a, board, 0, photoCell("지응", second)).andExpect(status().isOk()).andExpect(jsonPath("$.cells[0].photoUrl").value(org.hamcrest.Matchers.not(url)));
        assertThat(files(board)).isEqualTo(1);
        // 사진을 그대로 두고 글만 바꾼다
        fill(a, board, 0, cell("지응이", "photo")).andExpect(status().isOk()).andExpect(jsonPath("$.cells[0].photoUrl").isNotEmpty());
        assertThat(files(board)).isEqualTo(1);

        // 남의 것, 없는 것, 이상한 값은 쓰지 못한다
        String mine = stage(a, board);
        for (String bad : new String[] {mine, "00000000-0000-0000-0000-000000000000.jpg", "../../etc/passwd"}) {
            fill(b, board, 1, photoCell("민", bad)).andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("INVALID_PHOTO"));
        }
        // 내리면 받아 둔 것까지 지운다
        mvc.perform(delete("/boards/" + board + "/cells/0").header("Authorization", bearer(a))).andExpect(status().is2xxSuccessful());
        assertThat(files(board)).isZero();
        // 받아 두고 다시 오지 않은 것은 하루가 지나면 지운다. 칸이 쓰는 것은 남긴다
        fill(a, board, 0, photoCell("지응", stage(a, board))).andExpect(status().isOk());
        stage(b, board);
        assertThat(service.purgeStaged(java.time.Instant.now())).isZero();
        assertThat(service.purgeStaged(java.time.Instant.now().plus(java.time.Duration.ofDays(2)))).isGreaterThanOrEqualTo(1);
        assertThat(files(board)).isEqualTo(1);
        // 올리지 않고 나가도 남지 않는다
        stage(b, board);
        mvc.perform(delete("/boards/" + board + "/membership").header("Authorization", bearer(b))).andExpect(status().isNoContent());
        assertThat(files(board)).isEqualTo(1);
    }

    @Test
    void 사진을_먼저_받는_것도_참여한_사람과_사진만_된다() throws Exception {
        String a = login("d-stage-c");
        String outsider = login("d-stage-d");
        String board = newBoard(a, "ROWS_4");
        mvc.perform(post("/boards/" + board + "/photos").header("Authorization", bearer(outsider)).contentType(MediaType.IMAGE_JPEG).content(JPEG))
                .andExpect(status().isForbidden());
        mvc.perform(post("/boards/" + board + "/photos").header("Authorization", bearer(a)).contentType(MediaType.TEXT_PLAIN).content("not an image"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("INVALID_PHOTO"));
        Board b = boards.findById(board).orElseThrow();
        b.setPeriod(b.getStartDate().minusYears(1), b.getEndDate().minusYears(1));
        boards.save(b);
        mvc.perform(post("/boards/" + board + "/photos").header("Authorization", bearer(a)).contentType(MediaType.IMAGE_JPEG).content(JPEG))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.error").value("CLOSED"));
    }
}
