package com.mechuri.runary.drawing;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.nullValue;
import static org.mockito.BDDMockito.given;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import com.jayway.jsonpath.JsonPath;
import com.mechuri.runary.account.AccountRepository;
import com.mechuri.runary.account.AppleTokenVerifier;
import com.mechuri.runary.account.KakaoTokenVerifier;

// 합동 그리기 FRD(러너리즈 개편): §1 목록, §2 이름과 기간, §3 로그인 전 초대, §5 올리는 경로, §7 나가기, §8 보관과 한 번 더
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:runaries;DB_CLOSE_DELAY=-1",
        "app.jwt-secret=dGVzdC1zZWNyZXQtdGVzdC1zZWNyZXQtdGVzdC1zZWNyZXQ=",
        "app.photo-dir=build/test-photos-runaries",
        "spring.jpa.properties.hibernate.generate_statistics=true"
})
@AutoConfigureMockMvc
class RunariesTest {

    private static final LocalDate TODAY = LocalDate.now(Board.KST);

    @Autowired MockMvc mvc;
    @Autowired BoardRepository boards;
    @Autowired BoardMemberRepository members;
    @Autowired BoardCellRepository cells;
    @Autowired DrawingService service;
    @Autowired RouteShapeBackfill backfill;
    @Autowired jakarta.persistence.EntityManagerFactory emf;
    @MockitoBean AppleTokenVerifier apple;
    @MockitoBean KakaoTokenVerifier kakao;

    @Autowired AccountHideRepository hides;
    @Autowired CheerRepository cheers;
    @Autowired AccountRepository accounts;

    // 닉네임은 서로 겹칠 수 없어서 시험마다 비우고 시작한다
    @BeforeEach
    void clean() {
        cheers.deleteAll();
        cells.deleteAll();
        members.deleteAll();
        boards.deleteAll();
        hides.deleteAll();
        accounts.deleteAll();
    }

    /** 닉네임까지 마친 사람 */
    private String login(String user, String nickname) throws Exception {
        given(apple.verify(user)).willReturn(user);
        String body = mvc.perform(post("/auth/apple").contentType(MediaType.APPLICATION_JSON)
                .content("{\"identityToken\":\"" + user + "\"}")).andReturn().getResponse().getContentAsString();
        String token = JsonPath.read(body, "$.token");
        mvc.perform(put("/me/nickname").header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON).content("{\"nickname\":\"" + nickname + "\"}"))
                .andExpect(status().is2xxSuccessful());
        return token;
    }

    private ResultActions call(org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder req, String token, String body) throws Exception {
        if (token != null) {
            req.header("Authorization", "Bearer " + token);
        }
        return mvc.perform(body == null ? req : req.contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private static String read(ResultActions r, String path) throws Exception {
        Object v = JsonPath.read(r.andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8), path);
        return v == null ? null : v.toString();
    }

    private ResultActions create(String token, String name, LocalDate start, LocalDate end) throws Exception {
        return call(post("/boards"), token, "{\"layout\":\"ROWS_4\",\"name\":" + (name == null ? "null" : "\"" + name + "\"")
                + ",\"startDate\":\"" + start + "\",\"endDate\":\"" + end + "\"}");
    }

    private String board(String token, String name) throws Exception {
        return read(create(token, name, TODAY.minusDays(1), TODAY.plusDays(5)).andExpect(status().isCreated()), "$.id");
    }

    private void join(String token, String board) throws Exception {
        call(post("/boards/" + board + "/join"), token, null).andExpect(status().isNoContent());
    }

    private static String cell(String name, long startedAt, String style) {
        return "{\"name\":\"" + name + "\",\"background\":\"default-1\",\"routeStyle\":\"" + style + "\",\"record\":{\"startedAt\":" + startedAt
                + ",\"durationSeconds\":1800,\"distanceMeters\":5000,\"points\":[{\"latitude\":37.52,\"longitude\":127.03},"
                + "{\"latitude\":37.53,\"longitude\":127.05},{\"latitude\":37.525,\"longitude\":127.04}]}}";
    }

    private ResultActions fill(String token, String board, String name) throws Exception {
        return call(put("/boards/" + board + "/cells/0"), token, cell(name, System.currentTimeMillis() / 1000, "light-runner"));
    }

    /** 기간을 과거로 옮겨 끝난 것으로 만든다. */
    private void end(String board) {
        Board b = boards.findById(board).orElseThrow();
        b.setPeriod(TODAY.minusDays(8), TODAY.minusDays(2));
        boards.save(b);
    }

    @Test
    void 이름과_기간을_정해_만들고_초대받은_사람에게도_그_이름이_보인다() throws Exception {
        String a = login("r-name-a", "민준");
        String b = login("r-name-b", "서연");
        LocalDate end = TODAY.plusDays(40);
        String id = read(create(a, " 한강 러너들 ", TODAY.minusDays(60), end).andExpect(status().isCreated())
                .andExpect(jsonPath("$.name").value("한강 러너들"))
                .andExpect(jsonPath("$.startDate").value(TODAY.minusDays(60).toString()))
                .andExpect(jsonPath("$.endDate").value(end.toString()))
                .andExpect(jsonPath("$.closesAt").value(end.plusDays(1).atStartOfDay(Board.KST).toInstant().toString())), "$.id");
        call(get("/boards/" + id + "/preview"), b, null).andExpect(jsonPath("$.name").value("한강 러너들"))
                .andExpect(jsonPath("$.inviter").value("민준")).andExpect(jsonPath("$.endDate").value(end.toString()));

        // 바꾼 이름은 나에게만 보인다. 비우면 처음 이름으로 돌아간다
        join(b, id);
        call(put("/boards/" + id + "/name"), b, "{\"name\":\"토요 러너스\"}").andExpect(status().isOk()).andExpect(jsonPath("$.name").value("토요 러너스"));
        call(get("/boards/" + id), a, null).andExpect(jsonPath("$.name").value("한강 러너들"));
        call(put("/boards/" + id + "/name"), b, "{\"name\":\" \"}").andExpect(jsonPath("$.name").value("한강 러너들"));
        call(put("/boards/" + id + "/name"), b, "{\"name\":\"" + "가".repeat(21) + "\"}").andExpect(status().isBadRequest());
    }

    @Test
    void 기간을_안_보내는_옛_앱은_이번_주로_만들어진다() throws Exception {
        String a = login("r-old", "민준");
        LocalDate sunday = Board.sundayOf(TODAY);
        call(post("/boards"), a, "{\"layout\":\"ROWS_4\"}").andExpect(status().isCreated())
                .andExpect(jsonPath("$.weekStart").value(sunday.toString()))
                .andExpect(jsonPath("$.startDate").value(sunday.toString()))
                .andExpect(jsonPath("$.endDate").value(sunday.plusDays(6).toString()))
                .andExpect(jsonPath("$.name").value(nullValue()));
    }

    @Test
    void 끝나는_날이_시작하는_날이나_오늘보다_앞이면_만들_수_없다() throws Exception {
        String a = login("r-period", "민준");
        create(a, null, TODAY.plusDays(3), TODAY.plusDays(2)).andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("INVALID_PERIOD"));
        create(a, null, TODAY.minusDays(9), TODAY.minusDays(1)).andExpect(status().isBadRequest());
        create(a, null, TODAY, TODAY).andExpect(status().isCreated());
        create(a, null, TODAY.plusDays(20), TODAY.plusDays(26)).andExpect(status().isCreated());
    }

    @Test
    void 기간_안에_시작한_러닝만_올릴_수_있다() throws Exception {
        String a = login("r-window", "민준");
        String id = read(create(a, null, TODAY.minusDays(20), TODAY.plusDays(1)), "$.id");
        long from = TODAY.minusDays(20).atStartOfDay(Board.KST).toEpochSecond();
        call(put("/boards/" + id + "/cells/0"), a, cell("민준", from - 1, "trace")).andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("OUT_OF_WEEK"));
        call(put("/boards/" + id + "/cells/0"), a, cell("민준", from, "trace")).andExpect(status().isOk()).andExpect(jsonPath("$.cells[0].routeStyle").value("trace"));
        String later = read(create(a, null, TODAY.plusDays(3), TODAY.plusDays(9)), "$.id");
        fill(a, later, "민준").andExpect(status().isBadRequest());
    }

    @Test
    void 앱의_프리셋과_옛_선_모양을_모두_받는다() throws Exception {
        String a = login("r-style", "민준");
        String id = board(a, null);
        long now = System.currentTimeMillis() / 1000;
        for (String s : List.of("default-drawing", "light-runner", "trace", "segment-lighting", "spark-particles", "footprint-glow", "quail-runner", "plain", "neon", "dash")) {
            call(put("/boards/" + id + "/cells/0"), a, cell("민준", now, s)).andExpect(status().isOk()).andExpect(jsonPath("$.cells[0].routeStyle").value(s));
        }
        call(put("/boards/" + id + "/cells/0"), a, cell("민준", now, "rainbow")).andExpect(status().isBadRequest());
    }

    @Test
    void 초대는_로그인하지_않아도_보이고_친구_이름과_러닝은_없다() throws Exception {
        String a = login("r-open-a", "민준");
        String b = login("r-open-b", "하늘");
        String id = board(a, "한강 러너들");
        join(b, id);
        fill(b, id, "하늘").andExpect(status().isOk());
        String body = call(get("/boards/" + id + "/preview"), null, null).andExpect(status().isOk())
                .andExpect(jsonPath("$.inviter").value("민준")).andExpect(jsonPath("$.name").value("한강 러너들"))
                .andExpect(jsonPath("$.filled").value(1)).andExpect(jsonPath("$.member").value(false))
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertThat(body).doesNotContain("하늘").doesNotContain("points").doesNotContain("latitude");
        // 나머지는 로그인이 있어야 한다
        call(get("/boards/" + id), null, null).andExpect(status().isUnauthorized());
        call(post("/boards/" + id + "/join"), null, null).andExpect(status().isUnauthorized());
        call(get("/boards/mine"), null, null).andExpect(status().isUnauthorized());
        call(get("/boards/없는-것/preview"), null, null).andExpect(status().isNotFound());
    }

    @Test
    void 아직_안_올린_사람의_닉네임을_준다() throws Exception {
        String a = login("r-wait-a", "민준");
        String b = login("r-wait-b", "하늘");
        String c = login("r-wait-c", "유진");
        String id = board(a, null);
        join(b, id);
        join(c, id);
        fill(b, id, "하늘").andExpect(status().isOk());
        call(get("/boards/" + id), a, null).andExpect(jsonPath("$.waiting", hasSize(1)))
                .andExpect(jsonPath("$.waiting[0].name").value("유진")).andExpect(jsonPath("$.waiting[0].key").isNotEmpty());
        // 내 자리의 값은 친구에게 보이는 것과 같다
        String key = read(call(get("/boards/" + id), a, null), "$.waiting[0].key");
        call(get("/boards/" + id), c, null).andExpect(jsonPath("$.myKey").value(key));
        // 나는 빼고 준다. 내 자리는 앱이 따로 그린다
        call(get("/boards/" + id), c, null).andExpect(jsonPath("$.waiting[*].name", contains("민준")));
        // 숨긴 사람은 보이지 않는다
        call(post("/boards/" + id + "/cells/0/hide"), c, null).andExpect(status().isNoContent());
        call(delete("/boards/" + id + "/cells/0"), b, null).andExpect(status().is2xxSuccessful());
        call(get("/boards/" + id), c, null).andExpect(jsonPath("$.waiting[*].name", contains("민준")));
    }

    @Test
    void 실제_위도와_경도는_저장하지도_주지도_않는다() throws Exception {
        String a = login("r-shape", "민준");
        String id = board(a, null);
        ResultActions res = fill(a, id, "민준").andExpect(status().isOk());
        String body = res.andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertThat(body).doesNotContain("37.5").doesNotContain("127.0");
        assertThat(cells.findByBoardIdOrderBySlot(id).getFirst().getRecord()).doesNotContain("37.5").doesNotContain("127.0");
        // 거리와 시간은 그대로다
        res.andExpect(jsonPath("$.cells[0].record.distanceMeters").value(5000.0)).andExpect(jsonPath("$.cells[0].record.points", hasSize(3)));
    }

    @Test
    void 전에_올린_실제_좌표도_모양으로_바꾼다() throws Exception {
        String a = login("r-backfill", "민준");
        String id = board(a, null);
        fill(a, id, "민준").andExpect(status().isOk());
        BoardCell old = cells.findByBoardIdOrderBySlot(id).getFirst();
        old.setShape("{\"startedAt\":1.0,\"durationSeconds\":60.0,\"distanceMeters\":100.0,\"points\":[{\"latitude\":37.52,\"longitude\":127.03},{\"latitude\":37.53,\"longitude\":127.05}]}", null);
        org.springframework.test.util.ReflectionTestUtils.setField(old, "shapeOnly", null);
        cells.save(old);
        // 바꾸기 전이라도 응답에는 나가지 않는다
        assertThat(call(get("/boards/" + id), a, null).andReturn().getResponse().getContentAsString()).doesNotContain("127.0");
        assertThat(backfill.convertAll()).isEqualTo(1);
        assertThat(cells.findByBoardIdOrderBySlot(id).getFirst().getRecord()).doesNotContain("37.5").contains("\"distanceMeters\":100.0");
        assertThat(backfill.convertAll()).isZero();
        // 목록의 작은 그림도 함께 채워진다
        call(get("/boards/mine"), a, null).andExpect(jsonPath("$.ongoing[0].thumbs[0].points", hasSize(2)));
    }

    @Test
    void 진행_중이면_나갈_수_있고_내_칸이_함께_지워진다() throws Exception {
        String a = login("r-leave-a", "민준");
        String b = login("r-leave-b", "하늘");
        String id = board(a, "한강 러너들");
        join(b, id);
        fill(a, id, "민준").andExpect(status().isOk());
        fill(b, id, "하늘").andExpect(status().isOk());
        call(delete("/boards/" + id + "/membership"), a, null).andExpect(status().isNoContent());
        call(get("/boards/" + id), a, null).andExpect(status().isForbidden());
        call(get("/boards/" + id), b, null).andExpect(jsonPath("$.filled").value(1)).andExpect(jsonPath("$.members").value(1));
        // 만든 사람이 나갔으면 남은 사람의 이름으로 초대한다
        call(get("/boards/" + id + "/preview"), null, null).andExpect(jsonPath("$.inviter").value("하늘"));
        join(a, id);
        call(get("/boards/" + id), a, null).andExpect(jsonPath("$.members").value(2));
        // 마지막 사람까지 나가면 지운다
        call(delete("/boards/" + id + "/membership"), a, null).andExpect(status().isNoContent());
        call(delete("/boards/" + id + "/membership"), b, null).andExpect(status().isNoContent());
        assertThat(boards.findById(id)).isEmpty();
        assertThat(cells.findByBoardIdOrderBySlot(id)).isEmpty();
    }

    @Test
    void 끝난_것은_내_목록에서만_지워지고_링크로_다시_열면_돌아온다() throws Exception {
        String a = login("r-remove-a", "민준");
        String b = login("r-remove-b", "하늘");
        String id = board(a, "한강 러너들");
        join(b, id);
        fill(a, id, "민준").andExpect(status().isOk());
        call(delete("/boards/" + id + "/listing"), a, null).andExpect(status().isConflict()).andExpect(jsonPath("$.error").value("STILL_OPEN"));
        end(id);
        call(delete("/boards/" + id + "/membership"), a, null).andExpect(status().isConflict()).andExpect(jsonPath("$.error").value("CLOSED"));
        call(delete("/boards/" + id + "/listing"), a, null).andExpect(status().isNoContent());
        call(get("/boards/mine"), a, null).andExpect(jsonPath("$.ended", hasSize(0)));
        call(get("/boards/mine"), b, null).andExpect(jsonPath("$.ended", hasSize(1))).andExpect(jsonPath("$.ended[0].filled").value(1));
        join(a, id);
        call(get("/boards/mine"), a, null).andExpect(jsonPath("$.ended[0].id").value(id));
        call(delete("/boards/" + id + "/listing"), a, null).andExpect(status().isNoContent());
        call(delete("/boards/" + id + "/listing"), b, null).andExpect(status().isNoContent());
        assertThat(boards.findById(id)).isEmpty();
    }

    @Test
    void 내_목록은_진행_중인_것과_끝난_것을_나눠_주고_끝난_것은_이어서_받는다() throws Exception {
        String a = login("r-list", "민준");
        String later = read(create(a, "나중", TODAY, TODAY.plusDays(20)), "$.id");
        String soon = read(create(a, "먼저", TODAY, TODAY.plusDays(2)), "$.id");
        String empty = board(a, "아무도 안 올림");
        end(empty);
        for (int i = 0; i < 5; i++) {
            String id = board(a, "지난 " + i);
            fill(a, id, "민준").andExpect(status().isOk());
            Board b = boards.findById(id).orElseThrow();
            b.setPeriod(TODAY.minusDays(20 + i), TODAY.minusDays(10));
            boards.save(b);
        }
        ResultActions first = call(get("/boards/mine?limit=3"), a, null).andExpect(status().isOk())
                .andExpect(jsonPath("$.ongoing[*].id", contains(soon, later)))
                .andExpect(jsonPath("$.ended[*].name", contains("지난 0", "지난 1", "지난 2")))
                .andExpect(jsonPath("$.ended[0].mine").value(true))
                .andExpect(jsonPath("$.ended[0].thumbs", hasSize(1)))
                .andExpect(jsonPath("$.ended[0].thumbs[0].routeStyle").value("light-runner"));
        String next = read(first, "$.next");
        call(get("/boards/mine?limit=3&before=" + next), a, null)
                .andExpect(jsonPath("$.ongoing", hasSize(0)))
                .andExpect(jsonPath("$.ended[*].name", contains("지난 3", "지난 4")))
                .andExpect(jsonPath("$.next").value(nullValue()));
        call(get("/boards/mine?before=%27drop"), a, null).andExpect(status().isBadRequest());
    }

    @Test
    void 목록은_개수가_늘어도_조회_횟수가_같다() throws Exception {
        String a = login("r-nplus", "민준");
        var stats = emf.unwrap(org.hibernate.SessionFactory.class).getStatistics();
        long[] used = new long[2];
        for (int round = 0; round < 2; round++) {
            for (int i = 0; i < (round == 0 ? 1 : 6); i++) {
                fill(a, board(a, "목록 " + i), "민준").andExpect(status().isOk());
            }
            stats.clear();
            call(get("/boards/mine"), a, null).andExpect(status().isOk());
            used[round] = stats.getPrepareStatementCount();
        }
        assertThat(used[1]).isEqualTo(used[0]);
    }

    @Test
    void 끝난_뒤_같은_친구들과_한_번_더_시작한다() throws Exception {
        String a = login("r-again-a", "민준");
        String b = login("r-again-b", "하늘");
        String c = login("r-again-c", "유진");
        String d = login("r-again-d", "서연");
        String id = board(a, "한강 러너들");
        join(b, id);
        join(c, id);
        join(d, id);
        fill(c, id, "유진").andExpect(status().isOk());
        String req = "{\"name\":\"한강 러너들\",\"startDate\":\"" + TODAY + "\",\"endDate\":\"" + TODAY.plusDays(6) + "\"}";
        call(post("/boards/" + id + "/again"), a, req).andExpect(status().isConflict()).andExpect(jsonPath("$.error").value("STILL_OPEN"));
        // 유진을 숨긴 사이, 서연은 나갔다
        call(post("/boards/" + id + "/cells/0/hide"), a, null).andExpect(status().isNoContent());
        call(delete("/boards/" + id + "/membership"), d, null).andExpect(status().isNoContent());
        end(id);
        // 창에는 실제로 들어갈 친구만 보인다. 숨긴 사이는 어느 쪽이 숨겼든 빠진다
        call(get("/boards/" + id), a, null).andExpect(jsonPath("$.againWith", contains("하늘")));
        call(get("/boards/" + id), c, null).andExpect(jsonPath("$.againWith", contains("하늘")));
        call(get("/boards/" + id), b, null).andExpect(jsonPath("$.againWith", contains("민준", "유진")));
        String next = read(call(post("/boards/" + id + "/again"), a, req).andExpect(status().isCreated())
                .andExpect(jsonPath("$.members").value(2)).andExpect(jsonPath("$.waiting[*].name", contains("하늘"))), "$.id");
        assertThat(next).isNotEqualTo(id);
        // 두 번째로 누른 사람은 이미 만든 것을 연다
        call(get("/boards/" + id), b, null).andExpect(jsonPath("$.nextBoardId").value(next));
        call(post("/boards/" + id + "/again"), b, req).andExpect(status().isOk()).andExpect(jsonPath("$.id").value(next));
        // 숨긴 사이였던 유진에게는 보이지 않고, 유진은 따로 시작할 수 있다. 이때도 숨긴 사이끼리는 들어가지 않는다
        call(get("/boards/" + id), c, null).andExpect(jsonPath("$.nextBoardId").value(nullValue()));
        call(post("/boards/" + id + "/again"), c, req).andExpect(status().isCreated()).andExpect(jsonPath("$.waiting[*].name", contains("하늘")));
    }

    @Test
    void 두_사람이_동시에_한_번_더를_눌러도_하나만_만들어진다() throws Exception {
        String a = login("r-race-a", "민준");
        String b = login("r-race-b", "하늘");
        String id = board(a, "한강 러너들");
        join(b, id);
        end(id);
        String req = "{\"name\":null,\"startDate\":\"" + TODAY + "\",\"endDate\":\"" + TODAY.plusDays(6) + "\"}";
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            List<Callable<String>> both = List.of(
                    () -> read(call(post("/boards/" + id + "/again"), a, req), "$.id"),
                    () -> read(call(post("/boards/" + id + "/again"), b, req), "$.id"));
            List<String> ids = new java.util.ArrayList<>();
            for (Future<String> f : pool.invokeAll(both)) {
                ids.add(f.get());
            }
            assertThat(ids.get(0)).isNotNull().isEqualTo(ids.get(1));
        } finally {
            pool.shutdown();
        }
        assertThat(boards.findAll().stream().filter(x -> id.equals(x.getPreviousBoardId()))).hasSize(1);
        assertThat(members.findByAccountId(boards.findById(id).orElseThrow().getCreatedBy())).hasSize(2);
    }

    @Test
    void 옛_앱의_이번_주_목록에도_그대로_나온다() throws Exception {
        String a = login("r-current", "민준");
        String week = read(call(post("/boards"), a, "{\"layout\":\"ROWS_4\"}"), "$.id");
        String fromToday = read(create(a, "오늘부터", TODAY, TODAY.plusDays(3)), "$.id");
        call(get("/boards/current"), a, null).andExpect(jsonPath("$[*].id", containsInAnyOrder(week, fromToday)));
    }

    private ResultActions cheer(String token, String board, int slot, String kind) throws Exception {
        return call(put("/boards/" + board + "/cells/" + slot + "/cheer"), token, "{\"kind\":\"" + kind + "\"}");
    }

    @Test
    void 친구의_러닝에_응원을_하나_보내고_바꾸고_취소한다() throws Exception {
        String a = login("r-cheer-a", "민준");
        String b = login("r-cheer-b", "하늘");
        String c = login("r-cheer-c", "유진");
        String id = board(a, null);
        join(b, id);
        join(c, id);
        fill(a, id, "민준").andExpect(status().isOk());
        fill(b, id, "하늘이").andExpect(status().isOk());

        cheer(c, id, 0, "COOL").andExpect(status().isNoContent());
        cheer(b, id, 0, "TOGETHER").andExpect(status().isNoContent());
        // 새것이 앞이다. 올린 사람은 여기서 쓰는 이름, 아직 안 올린 사람은 닉네임으로 보인다. 함께하는 모두에게 보인다
        call(get("/boards/" + id), a, null).andExpect(jsonPath("$.cells[0].cheers[*].name", contains("하늘이", "유진")))
                .andExpect(jsonPath("$.cells[0].cheers[*].mine", contains(false, false))).andExpect(jsonPath("$.cells[1].cheers", hasSize(0)));
        // 다른 말을 누르면 하나인 채로 바뀌고 가장 최근 것이 된다
        cheer(c, id, 0, "WELL_DONE").andExpect(status().isNoContent());
        call(get("/boards/" + id), c, null).andExpect(jsonPath("$.cells[0].cheers", hasSize(2)))
                .andExpect(jsonPath("$.cells[0].cheers[0].kind").value("WELL_DONE")).andExpect(jsonPath("$.cells[0].cheers[0].mine").value(true));
        // 취소. 이미 없어도 괜찮다
        for (int i = 0; i < 2; i++) {
            call(delete("/boards/" + id + "/cells/0/cheer"), c, null).andExpect(status().isNoContent());
        }
        call(get("/boards/" + id), a, null).andExpect(jsonPath("$.cells[0].cheers[*].name", contains("하늘이")));

        cheer(a, id, 0, "COOL").andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("OWN_CELL"));
        cheer(a, id, 5, "COOL").andExpect(status().isNotFound());
        cheer(a, id, 1, "좋아요").andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("INVALID_CHEER"));
        call(put("/boards/" + id + "/cells/1/cheer"), a, "{}").andExpect(status().isBadRequest());
        cheer(login("r-cheer-out", "모르는"), id, 0, "COOL").andExpect(status().isForbidden());
        // 끝난 뒤에도 보낼 수 있다
        end(id);
        cheer(a, id, 1, "COOL").andExpect(status().isNoContent());
    }

    @Test
    void 안_본_응원만_새_응원으로_세고_내_러닝을_열면_사라진다() throws Exception {
        String a = login("r-new-a", "민준");
        String b = login("r-new-b", "하늘");
        String c = login("r-new-c", "유진");
        String id = board(a, null);
        join(b, id);
        join(c, id);
        fill(a, id, "민준").andExpect(status().isOk());
        fill(b, id, "하늘").andExpect(status().isOk());
        cheer(b, id, 0, "COOL").andExpect(status().isNoContent());
        cheer(c, id, 0, "COOL").andExpect(status().isNoContent());
        call(get("/boards/mine"), a, null).andExpect(jsonPath("$.ongoing[0].newCheers").value(2));
        call(get("/boards/mine"), b, null).andExpect(jsonPath("$.ongoing[0].newCheers").value(0));
        call(post("/boards/" + id + "/cheers/seen"), a, null).andExpect(status().isOk()).andExpect(jsonPath("$.cells[0].cheers", hasSize(2)));
        call(get("/boards/mine"), a, null).andExpect(jsonPath("$.ongoing[0].newCheers").value(0));
        // 이미 본 응원의 말만 바뀌면 새 응원으로 다시 세지 않는다
        cheer(b, id, 0, "TOGETHER").andExpect(status().isNoContent());
        call(get("/boards/mine"), a, null).andExpect(jsonPath("$.ongoing[0].newCheers").value(0));
        // 끝난 뒤에 받은 것도 센다
        end(id);
        call(delete("/boards/" + id + "/cells/0/cheer"), c, null).andExpect(status().isNoContent());
        cheer(c, id, 0, "WELL_DONE").andExpect(status().isNoContent());
        call(get("/boards/mine"), a, null).andExpect(jsonPath("$.ended[0].newCheers").value(1));
        // 아직 안 올린 사람이 불러도 괜찮다
        call(post("/boards/" + id + "/cheers/seen"), c, null).andExpect(status().isOk());
    }

    @Test
    void 숨긴_사람과는_응원이_보이지_않는다() throws Exception {
        String a = login("r-chide-a", "민준");
        String b = login("r-chide-b", "하늘");
        String c = login("r-chide-c", "유진");
        String id = board(a, null);
        join(b, id);
        join(c, id);
        fill(a, id, "민준").andExpect(status().isOk());
        fill(b, id, "하늘").andExpect(status().isOk());
        cheer(b, id, 0, "COOL").andExpect(status().isNoContent());
        cheer(c, id, 1, "COOL").andExpect(status().isNoContent());
        call(post("/boards/" + id + "/cells/1/hide"), a, null).andExpect(status().isNoContent());
        call(get("/boards/" + id), a, null).andExpect(jsonPath("$.cells[0].cheers", hasSize(0))).andExpect(jsonPath("$.cells[1].cheers", hasSize(0)));
        call(get("/boards/mine"), a, null).andExpect(jsonPath("$.ongoing[0].newCheers").value(0));
        cheer(a, id, 1, "COOL").andExpect(status().isNotFound());
        // 다른 사람에게는 그대로 보이고, 다시 보기를 누르면 돌아온다
        call(get("/boards/" + id), c, null).andExpect(jsonPath("$.cells[0].cheers", hasSize(1)));
        call(delete("/boards/" + id + "/cells/1/hide"), a, null).andExpect(status().isNoContent());
        call(get("/boards/" + id), a, null).andExpect(jsonPath("$.cells[0].cheers", hasSize(1)));
    }

    @Test
    void 칸이_지워지거나_나가거나_탈퇴하면_응원도_지워진다() throws Exception {
        String a = login("r-cdel-a", "민준");
        String b = login("r-cdel-b", "하늘");
        String c = login("r-cdel-c", "유진");
        String id = board(a, null);
        String other = board(a, "다른 곳");
        join(b, id);
        join(c, id);
        join(b, other);
        fill(a, id, "민준").andExpect(status().isOk());
        fill(b, id, "하늘").andExpect(status().isOk());
        fill(a, other, "민준").andExpect(status().isOk());
        cheer(b, id, 0, "COOL").andExpect(status().isNoContent());
        cheer(b, other, 0, "COOL").andExpect(status().isNoContent());
        cheer(c, id, 0, "COOL").andExpect(status().isNoContent());
        cheer(a, id, 1, "COOL").andExpect(status().isNoContent());
        assertThat(cheers.count()).isEqualTo(4);
        // 하늘이 나가면 받은 것과 그 안에서 보낸 것만 지워진다
        call(delete("/boards/" + id + "/membership"), b, null).andExpect(status().isNoContent());
        assertThat(cheers.count()).isEqualTo(2);
        call(get("/boards/" + other), a, null).andExpect(jsonPath("$.cells[0].cheers", hasSize(1)));
        // 내렸다가 다시 올리면 응원은 처음부터다. 다시 꾸미기만 하면 남는다
        fill(a, id, "민준").andExpect(status().isOk()).andExpect(jsonPath("$.cells[0].cheers", hasSize(1)));
        call(delete("/boards/" + id + "/cells/0"), a, null).andExpect(status().isNoContent());
        fill(a, id, "민준").andExpect(status().isOk()).andExpect(jsonPath("$.cells[0].cheers", hasSize(0)));
        // 탈퇴하면 보낸 것도 지워진다
        call(delete("/me"), b, null).andExpect(status().is2xxSuccessful());
        assertThat(cheers.count()).isZero();
    }

    @Test
    void 동시에_두_번_눌러도_응원과_참여는_하나다() throws Exception {
        String a = login("r-dbl-a", "민준");
        String b = login("r-dbl-b", "하늘");
        String id = board(a, null);
        fill(a, id, "민준").andExpect(status().isOk());
        assertThat(twice(() -> call(post("/boards/" + id + "/join"), b, null))).containsOnly(204);
        assertThat(members.findByBoardId(id)).hasSize(2);
        assertThat(twice(() -> cheer(b, id, 0, "COOL"))).containsOnly(204);
        assertThat(cheers.count()).isEqualTo(1);
    }

    private static List<Integer> twice(Callable<ResultActions> request) throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Callable<Integer> one = () -> request.call().andReturn().getResponse().getStatus();
            List<Integer> codes = new java.util.ArrayList<>();
            for (Future<Integer> f : pool.invokeAll(List.of(one, one))) {
                codes.add(f.get());
            }
            return codes;
        } finally {
            pool.shutdown();
        }
    }

    @Test
    void 나만_보는_이름을_지어도_만든_사람이_정한_이름이_함께_온다() throws Exception {
        String a = login("r-first-a", "민준");
        String b = login("r-first-b", "하늘");
        String id = board(a, "한강 러너들");
        join(b, id);
        call(put("/boards/" + id + "/name"), b, "{\"name\":\"귀찮은 모임\"}").andExpect(status().is2xxSuccessful());
        call(get("/boards/" + id), b, null).andExpect(jsonPath("$.name").value("귀찮은 모임")).andExpect(jsonPath("$.firstName").value("한강 러너들"));
        call(get("/boards/" + id), a, null).andExpect(jsonPath("$.name").value("한강 러너들"));
    }

    @Test
    void 이어진_것에서_나갔다가_한_번_더를_누르면_그곳으로_돌아간다() throws Exception {
        String a = login("r-back-a", "민준");
        String b = login("r-back-b", "하늘");
        String id = board(a, "한강 러너들");
        join(b, id);
        end(id);
        String req = "{\"name\":null,\"startDate\":\"" + TODAY + "\",\"endDate\":\"" + TODAY.plusDays(6) + "\"}";
        String next = read(call(post("/boards/" + id + "/again"), a, req).andExpect(status().isCreated()), "$.id");
        call(delete("/boards/" + next + "/membership"), b, null).andExpect(status().isNoContent());
        call(get("/boards/" + id), b, null).andExpect(jsonPath("$.nextBoardId").value(nullValue()));
        call(post("/boards/" + id + "/again"), b, req).andExpect(status().isOk()).andExpect(jsonPath("$.id").value(next))
                .andExpect(jsonPath("$.members").value(2));
        assertThat(boards.count()).isEqualTo(2);
    }

    @Test
    void 숨긴_사이라_따로_시작한_것도_두_번_만들지_않는다() throws Exception {
        String a = login("r-apart-a", "민준");
        String b = login("r-apart-b", "하늘");
        String c = login("r-apart-c", "유진");
        String id = board(a, "한강 러너들");
        join(b, id);
        join(c, id);
        fill(a, id, "민준").andExpect(status().isOk());
        call(post("/boards/" + id + "/cells/0/hide"), c, null).andExpect(status().isNoContent());
        end(id);
        String req = "{\"name\":null,\"startDate\":\"" + TODAY + "\",\"endDate\":\"" + TODAY.plusDays(6) + "\"}";
        call(post("/boards/" + id + "/again"), a, req).andExpect(status().isCreated());
        String own = read(call(post("/boards/" + id + "/again"), c, req).andExpect(status().isCreated()), "$.id");
        call(get("/boards/" + id), c, null).andExpect(jsonPath("$.nextBoardId").value(own));
        call(post("/boards/" + id + "/again"), c, req).andExpect(status().isOk()).andExpect(jsonPath("$.id").value(own));
        assertThat(boards.count()).isEqualTo(3);
    }

    @Test
    void 보는_사이_칸_주인이_바뀌면_응원과_숨기기와_신고를_받지_않는다() throws Exception {
        String a = login("r-key-a", "민준");
        String b = login("r-key-b", "서연");
        String c = login("r-key-c", "유진");
        String id = board(a, null);
        join(b, id);
        join(c, id);
        fill(a, id, "민준").andExpect(status().isOk());
        String key = read(call(get("/boards/" + id), c, null), "$.cells[0].key");
        call(delete("/boards/" + id + "/cells/0"), a, null).andExpect(status().is2xxSuccessful());
        fill(b, id, "서연").andExpect(status().isOk());

        String at = "/boards/" + id + "/cells/0/";
        call(put(at + "cheer?cell=" + key), c, "{\"kind\":\"COOL\"}").andExpect(status().isNotFound()).andExpect(jsonPath("$.error").value("NO_CELL"));
        call(delete(at + "cheer?cell=" + key), c, null).andExpect(status().isNotFound());
        call(post(at + "hide?cell=" + key), c, null).andExpect(status().isNotFound());
        call(post(at + "report?cell=" + key), c, "{\"reason\":\"OTHER\"}").andExpect(status().isNotFound());
        assertThat(cheers.count()).isZero();
        assertThat(hides.count()).isZero();

        String now = read(call(get("/boards/" + id), c, null), "$.cells[0].key");
        assertThat(now).isNotEqualTo(key);
        call(put(at + "cheer?cell=" + now), c, "{\"kind\":\"COOL\"}").andExpect(status().isNoContent());
        call(post(at + "hide?cell=" + now), c, null).andExpect(status().isNoContent());
        // 숨긴 칸도 key가 와서 되돌릴 수 있다
        call(get("/boards/" + id), c, null).andExpect(jsonPath("$.cells[0].key").value(now));
        call(delete(at + "hide?cell=" + now), c, null).andExpect(status().isNoContent());
        // 1.1.0은 key를 보내지 않는다
        cheer(c, id, 0, "TOGETHER").andExpect(status().isNoContent());
    }
}
