package com.mechuri.runary.drawing;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.BDDMockito.given;
import static org.mockito.BDDMockito.willAnswer;
import static org.mockito.BDDMockito.willThrow;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.List;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import com.jayway.jsonpath.JsonPath;
import com.mechuri.runary.account.AccountRepository;
import com.mechuri.runary.account.AppleTokenVerifier;
import com.mechuri.runary.account.KakaoTokenVerifier;
import com.mechuri.runary.drawing.BoardNews.Kind;
import com.mechuri.runary.push.Push;
import com.mechuri.runary.push.PushSender;

// 합동 그리기 FRD §16 알림: 누구에게, 언제, 어떤 글로 보내는지
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:alarm;DB_CLOSE_DELAY=-1",
        "app.jwt-secret=dGVzdC1zZWNyZXQtdGVzdC1zZWNyZXQtdGVzdC1zZWNyZXQ=",
        "app.photo-dir=build/test-photos-alarm",
        "app.scheduler-token=wake-up"
})
@AutoConfigureMockMvc
class BoardAlarmTest {

    private static final LocalDate TODAY = LocalDate.now(Board.KST);

    @Autowired MockMvc mvc;
    @Autowired BoardAlarm alarm;
    @Autowired BoardRepository boards;
    @Autowired BoardMemberRepository members;
    @Autowired BoardCellRepository cells;
    @Autowired BoardNewsRepository news;
    @Autowired AccountHideRepository hides;
    @Autowired AccountRepository accounts;
    @MockitoBean AppleTokenVerifier apple;
    @MockitoBean KakaoTokenVerifier kakao;
    @MockitoBean PushSender sender;

    private final List<Push> sent = new ArrayList<>();

    @BeforeEach
    void clean() {
        news.deleteAll();
        cells.deleteAll();
        members.deleteAll();
        boards.deleteAll();
        hides.deleteAll();
        accounts.deleteAll();
        sent.clear();
        willAnswer(i -> sent.addAll(i.getArgument(0))).given(sender).send(anyList(), any());
    }

    record User(Long id, String token) {}

    private User user(String nickname) throws Exception {
        given(apple.verify(nickname)).willReturn(nickname);
        String token = JsonPath.read(mvc.perform(post("/auth/apple").contentType(MediaType.APPLICATION_JSON)
                .content("{\"identityToken\":\"" + nickname + "\"}")).andReturn().getResponse().getContentAsString(), "$.token");
        call(put("/me/nickname"), token, "{\"nickname\":\"" + nickname + "\"}");
        return new User(accounts.findAll().stream().filter(a -> nickname.equals(a.getNickname())).findFirst().orElseThrow().getId(), token);
    }

    private String call(MockHttpServletRequestBuilder request, String token, String body) throws Exception {
        request.header("Authorization", "Bearer " + token);
        return mvc.perform(body == null ? request : request.contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().is2xxSuccessful()).andReturn().getResponse().getContentAsString();
    }

    private String board(User who, String name, LocalDate start, LocalDate end, User... friends) throws Exception {
        String id = JsonPath.read(call(post("/boards"), who.token(), "{\"layout\":\"ROWS_4\",\"name\":" + (name == null ? "null" : "\"" + name + "\"")
                + ",\"startDate\":\"" + start + "\",\"endDate\":\"" + end + "\"}"), "$.id");
        for (User friend : friends) {
            call(post("/boards/" + id + "/join"), friend.token(), null);
        }
        return id;
    }

    /** 알림 없이 칸만 채운다. 시각을 정해 두고 보려고 알림은 따로 부른다. */
    private void cell(User who, String board, String name) {
        int slot = (int) cells.countByBoardId(board);
        BoardCell cell = new BoardCell(board, slot, who.id());
        cell.fill(name, "default-1", null, null, "{\"startedAt\":0,\"durationSeconds\":1,\"distanceMeters\":1,\"points\":[]}", "[]",
                null, 0.8, true, false, "trace");
        cells.save(cell);
    }

    private void upload(User who, String board, String name, ZonedDateTime at) {
        cell(who, board, name);
        alarm.happened(who.id(), board, Kind.UPLOAD, at);
    }

    private static ZonedDateTime at(LocalDate day, int hour, int minute) {
        return day.atTime(LocalTime.of(hour, minute)).atZone(Board.KST);
    }

    private List<String> to(User who) {
        return sent.stream().filter(p -> p.accountId().equals(who.id())).map(p -> (p.quiet() ? "(조용히) " : "") + p.title() + " / " + p.body()).toList();
    }

    @Test
    void 낮에_올리면_올린_사람을_뺀_모두에게_바로_보낸다() throws Exception {
        User a = user("민준"), b = user("서연"), c = user("하늘");
        String id = board(a, "한강 러너들", TODAY, TODAY.plusDays(5), b, c);
        call(put("/boards/" + id + "/name"), c.token(), "{\"name\":\"내가 바꾼 이름\"}");
        upload(a, id, "민준", at(TODAY, 14, 0));
        assertThat(to(a)).isEmpty();
        assertThat(to(b)).containsExactly("민준님이 러닝을 올렸어요 / 한강 러너들 · 1명 올림");
        assertThat(to(c)).containsExactly("민준님이 러닝을 올렸어요 / 내가 바꾼 이름 · 1명 올림");
        // 다시 꾸미거나, 내렸다가 다시 올려도 또 울리지 않는다
        alarm.happened(a.id(), id, Kind.UPLOAD, at(TODAY, 18, 0));
        assertThat(sent).hasSize(2);
    }

    @Test
    void 한_시간_안에_더_올리면_소리_없이_앞의_알림을_바꾼다() throws Exception {
        User a = user("민준"), b = user("서연"), c = user("하늘"), d = user("예린");
        String id = board(a, "한강 러너들", TODAY, TODAY.plusDays(5), b, c, d);
        upload(a, id, "민준", at(TODAY, 14, 0));
        upload(b, id, "서연", at(TODAY, 14, 30));
        upload(c, id, "하늘", at(TODAY, 14, 59));
        assertThat(to(d)).containsExactly("민준님이 러닝을 올렸어요 / 한강 러너들 · 1명 올림",
                "(조용히) 서연님 외 1명이 러닝을 올렸어요 / 한강 러너들 · 2명 올림",
                "(조용히) 하늘님 외 2명이 러닝을 올렸어요 / 한강 러너들 · 3명 올림");
        List<String> groups = sent.stream().filter(p -> p.accountId().equals(d.id())).map(Push::group).distinct().toList();
        assertThat(groups).hasSize(1);
        assertThat(groups.getFirst().length()).isLessThanOrEqualTo(64);
        // 처음 올린 사람에게는 두 번째 것이 첫 알림이라 소리가 난다
        assertThat(to(a)).containsExactly("서연님이 러닝을 올렸어요 / 한강 러너들 · 2명 올림",
                "(조용히) 하늘님 외 1명이 러닝을 올렸어요 / 한강 러너들 · 3명 올림");
        sent.clear();
        upload(d, id, "예린", at(TODAY, 16, 0));
        assertThat(to(a)).containsExactly("예린님이 러닝을 올렸어요 / 한강 러너들 · 4명 올림");
    }

    @Test
    void 밤에_올린_것은_아침_8시에_모아서_한_번_보낸다() throws Exception {
        User a = user("민준"), b = user("서연"), c = user("하늘");
        String id = board(a, "한강 러너들", TODAY.minusDays(1), TODAY.plusDays(5), b, c);
        upload(a, id, "민준", at(TODAY.minusDays(1), 21, 0));
        upload(b, id, "서연", at(TODAY, 7, 59));
        assertThat(sent).isEmpty();
        alarm.runDue(at(TODAY, 7, 59));
        assertThat(sent).isEmpty();
        alarm.runDue(at(TODAY, 8, 0));
        assertThat(to(a)).containsExactly("서연님이 러닝을 올렸어요 / 한강 러너들 · 2명 올림");
        assertThat(to(b)).containsExactly("민준님이 러닝을 올렸어요 / 한강 러너들 · 2명 올림");
        assertThat(to(c)).containsExactly("서연님 외 1명이 러닝을 올렸어요 / 한강 러너들 · 2명 올림");
        // 또 불려도 다시 보내지 않고, 그 뒤 한 시간 안에 올린 것은 앞의 알림에 더한다
        alarm.runDue(at(TODAY, 8, 1));
        assertThat(sent).hasSize(3);
        sent.clear();
        upload(c, id, "하늘", at(TODAY, 8, 30));
        assertThat(to(a)).containsExactly("(조용히) 하늘님 외 1명이 러닝을 올렸어요 / 한강 러너들 · 3명 올림");
    }

    @Test
    void 밤사이_내린_러닝과_끝난_것은_아침에_알리지_않는다() throws Exception {
        User a = user("민준"), b = user("서연");
        String open = board(a, "하나", TODAY.minusDays(1), TODAY.plusDays(5), b);
        upload(a, open, "민준", at(TODAY, 1, 0));
        cells.deleteAll();
        String over = board(a, "둘", TODAY.minusDays(3), TODAY, b);
        upload(a, over, "민준", at(TODAY.minusDays(1), 23, 0));
        Board ended = boards.findById(over).orElseThrow();
        ended.setPeriod(TODAY.minusDays(3), TODAY.minusDays(1));
        boards.save(ended);
        alarm.runDue(at(TODAY, 8, 0));
        assertThat(sent).isEmpty();
        assertThat(news.findByAnnouncedAtIsNullOrderById()).isEmpty();
    }

    @Test
    void 하루_넘게_밀린_소식은_뒤늦게_알리지_않는다() throws Exception {
        User a = user("민준"), b = user("서연"), c = user("하늘");
        String id = board(a, "한강 러너들", TODAY.minusDays(3), TODAY.plusDays(5), b, c);
        upload(a, id, "민준", at(TODAY.minusDays(3), 23, 0));
        alarm.runDue(at(TODAY, 8, 0));
        assertThat(sent).isEmpty();
        upload(b, id, "서연", at(TODAY, 23, 0));
        alarm.runDue(at(TODAY.plusDays(1), 8, 0));
        assertThat(to(c)).containsExactly("서연님이 러닝을 올렸어요 / 한강 러너들 · 2명 올림");
    }

    @Test
    void 숨긴_사람이_올린_것은_보내지_않는다() throws Exception {
        User a = user("민준"), b = user("서연"), c = user("하늘");
        String id = board(a, "한강 러너들", TODAY, TODAY.plusDays(5), b, c);
        hides.save(new AccountHide(c.id(), a.id()));
        upload(a, id, "민준", at(TODAY, 14, 0));
        assertThat(to(c)).isEmpty();
        upload(b, id, "서연", at(TODAY, 14, 10));
        assertThat(to(c)).containsExactly("서연님이 러닝을 올렸어요 / 한강 러너들 · 2명 올림");
    }

    @Test
    void 완성은_둘_이상_올린_것만_끝난_다음_날_아침_9시에_한_번_보낸다() throws Exception {
        User a = user("민준"), b = user("서연"), c = user("하늘"), d = user("예린");
        String full = board(a, "한강 러너들", TODAY, TODAY.plusDays(1), b, c, d);
        String alone = board(a, "혼자", TODAY, TODAY.plusDays(1), b);
        cell(a, full, "민준");
        cell(b, full, "서연");
        cell(a, alone, "민준");
        LocalDate next = TODAY.plusDays(2);
        alarm.runDue(at(next, 8, 0));
        assertThat(sent).isEmpty();
        alarm.runDue(at(next, 9, 0));
        alarm.runDue(at(next, 9, 5));
        assertThat(sent).hasSize(4).allSatisfy(p -> {
            assertThat(p.boardId()).isEqualTo(full);
            assertThat(p.title()).isEqualTo("러너리즈가 완성됐어요");
            assertThat(p.body()).isEqualTo("두 명의 러닝이 한 장에 모였어요");
        });
        alarm.runDue(at(next.plusDays(1), 9, 0));
        assertThat(sent).hasSize(4);
    }

    @Test
    void 목록에서_지운_사람에게는_완성을_알리지_않는다() throws Exception {
        User a = user("민준"), b = user("서연");
        String id = board(a, "한강 러너들", TODAY, TODAY, b);
        cell(a, id, "민준");
        cell(b, id, "서연");
        BoardMember gone = members.findByBoardIdAndAccountId(id, b.id()).orElseThrow();
        gone.setRemovedAt(java.time.Instant.now());
        members.save(gone);
        alarm.runDue(at(TODAY.plusDays(1), 9, 0));
        assertThat(sent).extracting(Push::accountId).containsExactly(a.id());
    }

    @Test
    void 끝나기_전날_저녁_8시_50분에_안_올린_사람에게만_보내고_9시가_지나면_보내지_않는다() throws Exception {
        User a = user("민준"), b = user("서연");
        String id = board(a, "한강 러너들", TODAY, TODAY.plusDays(1), b);
        String oneDay = board(a, "하루", TODAY.plusDays(1), TODAY.plusDays(1), b);
        cell(a, id, "민준");
        alarm.runDue(at(TODAY, 20, 49));
        assertThat(sent).isEmpty();
        alarm.runDue(at(TODAY, 21, 0));
        assertThat(sent).isEmpty();
        alarm.runDue(at(TODAY, 20, 50));
        alarm.runDue(at(TODAY, 20, 55));
        assertThat(sent).hasSize(1);
        assertThat(to(b)).containsExactly("내일 밤 12시까지예요 / 내 자리가 아직 비어 있어요");
        assertThat(sent.getFirst().boardId()).isEqualTo(id).isNotEqualTo(oneDay);
        // 꺼져 있던 기기에 밤 9시가 넘어 도착하지 않는다
        assertThat(sent.getFirst().expiresAt()).isEqualTo(at(TODAY, 21, 0).toInstant());
    }

    @Test
    void 한_번_더_시작하면_새로_들어간_친구에게만_알린다() throws Exception {
        User a = user("민준"), b = user("서연"), c = user("하늘");
        LocalDate start = LocalDate.of(2040, 12, 27);
        String id = board(a, "한강 러너들", start, start.plusDays(6), b);
        alarm.happened(a.id(), id, Kind.AGAIN, ZonedDateTime.now(Board.KST).with(LocalTime.of(14, 0)).plusDays(1));
        // 그 뒤에 링크로 들어온 사람은 스스로 들어온 것이라 알리지 않는다
        call(post("/boards/" + id + "/join"), c.token(), null);
        assertThat(sent).hasSize(1);
        assertThat(to(b)).containsExactly("민준님이 한 번 더 시작했어요 / 한강 러너들 · 12월 27일 ~ 1월 2일");
    }

    @Test
    void 밤에_한_번_더_시작하고_올렸으면_아침에_시작한_것만_알린다() throws Exception {
        User a = user("민준"), b = user("서연");
        String id = board(a, null, TODAY, TODAY.plusDays(9), b);
        ZonedDateTime night = at(TODAY.plusDays(1), 23, 0);
        alarm.happened(a.id(), id, Kind.AGAIN, night);
        upload(a, id, "민준", night.plusMinutes(5));
        alarm.runDue(at(TODAY.plusDays(2), 8, 0));
        assertThat(sent).hasSize(1);
        assertThat(to(b).getFirst()).startsWith("민준님이 한 번 더 시작했어요 / ").endsWith("러너리즈");
    }

    @Test
    void 올리기는_알림이_실패해도_되고_나가면_알릴_일도_지워진다() throws Exception {
        User a = user("민준"), b = user("서연");
        String id = board(a, "한강 러너들", TODAY, TODAY.plusDays(5), b);
        willThrow(new IllegalStateException("애플 연결 실패")).given(sender).send(anyList(), any());
        call(put("/boards/" + id + "/cells/0"), a.token(), "{\"name\":\"민준\",\"background\":\"default-1\",\"routeStyle\":\"trace\",\"record\":{\"startedAt\":"
                + System.currentTimeMillis() / 1000 + ",\"durationSeconds\":1800,\"distanceMeters\":5000,\"points\":[{\"latitude\":37.52,\"longitude\":127.03}]}}");
        assertThat(cells.countByBoardId(id)).isEqualTo(1);
        assertThat(news.findAll()).hasSize(1);
        call(delete("/boards/" + id + "/membership"), a.token(), null);
        assertThat(news.findAll()).isEmpty();
    }

    @Test
    void 정한_토큰으로만_깨울_수_있다() throws Exception {
        mvc.perform(post("/internal/push")).andExpect(status().isNotFound());
        mvc.perform(post("/internal/push").header("X-Scheduler-Token", "wrong")).andExpect(status().isNotFound());
        mvc.perform(post("/internal/push").header("X-Scheduler-Token", "wake-up")).andExpect(status().isNoContent());
    }

    @Test
    void 이름과_기간의_글이_앱과_같다() {
        LocalDate wednesday = LocalDate.of(2026, 12, 23);
        assertThat(BoardText.defaultName(LocalDate.of(2026, 12, 20), LocalDate.of(2026, 12, 26), wednesday)).isEqualTo("이번 주 러너리즈");
        assertThat(BoardText.defaultName(LocalDate.of(2027, 2, 1), LocalDate.of(2027, 2, 28), wednesday)).isEqualTo("2월 러너리즈");
        assertThat(BoardText.defaultName(LocalDate.of(2026, 12, 29), LocalDate.of(2027, 1, 4), wednesday)).isEqualTo("12월 29일 ~ 1월 4일 러너리즈");
        assertThat(BoardText.period(LocalDate.of(2026, 12, 20), LocalDate.of(2026, 12, 26))).isEqualTo("12월 20일 ~ 26일");
        assertThat(BoardText.period(LocalDate.of(2026, 12, 20), LocalDate.of(2027, 12, 26))).isEqualTo("12월 20일 ~ 12월 26일");
        assertThat(BoardText.period(LocalDate.of(2026, 12, 20), LocalDate.of(2026, 12, 20))).isEqualTo("12월 20일");
        assertThat(BoardText.count(2) + BoardText.count(4) + BoardText.count(10)).isEqualTo("두네열");
    }
}
