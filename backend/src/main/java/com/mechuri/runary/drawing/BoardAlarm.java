package com.mechuri.runary.drawing;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Supplier;
import java.util.stream.Collectors;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import com.mechuri.runary.account.Account;
import com.mechuri.runary.account.AccountRepository;
import com.mechuri.runary.push.Push;
import com.mechuri.runary.push.PushSender;

/**
 * 합동 그리기 FRD §16 알림. 누구에게 무엇을 보낼지 정하고, 보내는 일은 PushSender가 한다.
 * 보낸 것으로 먼저 적고 나서 보낸다. 서버가 중간에 꺼지면 빠질 수는 있어도 같은 알림이 두 번 가지 않는다.
 */
@Component
class BoardAlarm {

    private static final Logger log = LoggerFactory.getLogger(BoardAlarm.class);
    static final LocalTime MORNING = LocalTime.of(8, 0);
    static final LocalTime DONE = LocalTime.of(9, 0);
    static final LocalTime CLOSING = LocalTime.of(20, 50);
    static final LocalTime NIGHT = LocalTime.of(21, 0);
    /** 이 시간 안에 또 올리면 새로 울리지 않고 앞의 알림을 바꾼다 */
    private static final Duration QUIET = Duration.ofHours(1);
    private static final Duration KEEP = Duration.ofDays(1);
    /** 올리는 요청 안에서 애플을 기다리는 시간. 이보다 늦으면 올리기를 먼저 마친다 */
    private static final Duration SOON = Duration.ofSeconds(2);
    /** 정해진 시각에 한꺼번에 보낼 때 기다리는 시간 */
    private static final Duration ALL = Duration.ofMinutes(2);

    private final BoardRepository boards;
    private final BoardMemberRepository members;
    private final BoardCellRepository cells;
    private final BoardNewsRepository news;
    private final AccountHideRepository hides;
    private final AccountRepository accounts;
    private final PushSender sender;
    private final TransactionTemplate tx;

    BoardAlarm(BoardRepository boards, BoardMemberRepository members, BoardCellRepository cells, BoardNewsRepository news,
               AccountHideRepository hides, AccountRepository accounts, PushSender sender, PlatformTransactionManager transactions) {
        this.boards = boards;
        this.members = members;
        this.cells = cells;
        this.news = news;
        this.hides = hides;
        this.accounts = accounts;
        this.sender = sender;
        this.tx = new TransactionTemplate(transactions);
    }

    /** 러닝을 올린 뒤에 부른다. 처음 올린 것만 알리므로 다시 꾸밀 때 불러도 된다. */
    void uploaded(Long who, String boardId) {
        quietly(() -> happened(who, boardId, BoardNews.Kind.UPLOAD, ZonedDateTime.now(Board.KST)));
    }

    void startedAgain(Long who, String boardId) {
        quietly(() -> happened(who, boardId, BoardNews.Kind.AGAIN, ZonedDateTime.now(Board.KST)));
    }

    /** 알리지 못했다고 올리기까지 실패하면 안 된다. */
    private void quietly(Runnable run) {
        try {
            run.run();
        } catch (DataIntegrityViolationException e) {
            log.debug("이미 알린 일입니다");
        } catch (RuntimeException e) {
            log.warn("알림을 만들지 못했습니다", e);
        }
    }

    void happened(Long who, String boardId, BoardNews.Kind kind, ZonedDateTime now) {
        if (news.existsByBoardIdAndAccountIdAndKind(boardId, who, kind)) {
            return;
        }
        send(SOON, () -> {
            Board board = boards.findById(boardId).orElse(null);
            if (board == null || board.isClosed(now.toInstant())) {
                return List.of();
            }
            boolean night = isNight(now.toLocalTime());
            BoardNews item = news.saveAndFlush(new BoardNews(boardId, who, kind, now.toInstant(), night ? null : now.toInstant()));
            return night ? List.of() : messages(board, List.of(item), now);
        });
    }

    /** 정해진 시각에 할 일. 여러 번 불러도 한 번만 보낸다. */
    void runDue(ZonedDateTime now) {
        LocalTime time = now.toLocalTime();
        LocalDate today = now.toLocalDate();
        if (isNight(time)) {
            return;
        }
        news.findByAnnouncedAtIsNullOrderById().stream()
                .collect(Collectors.groupingBy(BoardNews::getBoardId))
                .forEach((boardId, waiting) -> one(() -> morning(boardId, waiting, now)));
        if (!time.isBefore(DONE)) {
            boards.findByEndDateAndDonePushedAtIsNull(today.minusDays(1)).forEach(b -> one(() -> done(b, now)));
        }
        if (!time.isBefore(CLOSING)) {
            boards.findByEndDateAndClosingPushedAtIsNull(today.plusDays(1)).forEach(b -> one(() -> closing(b, now)));
        }
    }

    /** 하나가 실패해도 나머지는 보낸다. */
    private void one(Supplier<List<Push>> make) {
        quietly(() -> send(ALL, make));
    }

    private void send(Duration wait, Supplier<List<Push>> make) {
        List<Push> pushes = tx.execute(s -> make.get());
        sender.send(pushes == null ? List.of() : pushes, wait);
    }

    static boolean isNight(LocalTime time) {
        return time.isBefore(MORNING) || !time.isBefore(NIGHT);
    }

    /** 밤사이 생긴 일을 모아서 한 번 보낸다. 그사이 기간이 끝났으면 완성 알림만 보낸다. */
    private List<Push> morning(String boardId, List<BoardNews> waiting, ZonedDateTime now) {
        List<Long> claimed = waiting.stream().map(BoardNews::getId).filter(id -> news.announce(id, now.toInstant()) == 1).toList();
        Board board = boards.findById(boardId).orElse(null);
        if (claimed.isEmpty() || board == null || board.isClosed(now.toInstant())) {
            return List.of();
        }
        // 깨우는 설정을 켜기 전이나 꺼져 있던 동안 쌓인 것은 뒤늦게 알리지 않는다
        List<BoardNews> fresh = news.findAllById(claimed).stream().filter(n -> n.getHappenedAt().isAfter(now.minus(KEEP).toInstant())).toList();
        return fresh.isEmpty() ? List.of() : messages(board, fresh, now);
    }

    private List<Push> messages(Board board, List<BoardNews> fresh, ZonedDateTime now) {
        LocalDate today = now.toLocalDate();
        List<BoardMember> friends = friends(board);
        Map<Long, String> names = names(board);
        Map<Long, Set<Long>> hiddenBy = new HashMap<>();
        hides.findByAccountIdIn(friends.stream().map(BoardMember::getAccountId).toList())
                .forEach(h -> hiddenBy.computeIfAbsent(h.getAccountId(), k -> new HashSet<>()).add(h.getHiddenAccountId()));
        List<BoardNews> uploads = news.findByBoardIdAndKindAndAnnouncedAtIsNotNull(board.getId(), BoardNews.Kind.UPLOAD);
        Set<Long> freshIds = fresh.stream().map(BoardNews::getId).collect(Collectors.toSet());
        List<Push> out = new ArrayList<>();
        List<Long> loud = new ArrayList<>();
        for (BoardMember to : friends) {
            Set<Long> hidden = hiddenBy.getOrDefault(to.getAccountId(), new HashSet<>());
            hidden.add(to.getAccountId());

            // 한 번 더 시작한 것과 올린 것이 밤사이 함께 있었으면 시작한 것만 알린다. 누르면 올린 것도 보인다
            BoardNews again = fresh.stream().filter(n -> n.getKind() == BoardNews.Kind.AGAIN && !hidden.contains(n.getAccountId())
                    && to.getJoinedAt() != null && !to.getJoinedAt().isAfter(n.getHappenedAt())).findFirst().orElse(null);
            if (again != null) {
                String who = accounts.findById(again.getAccountId()).map(Account::getNickname).orElse("친구");
                out.add(push(to, who + "님이 한 번 더 시작했어요", BoardText.nameAndPeriod(board, to.getCustomName(), today),
                        board.getId() + "-again", false, now.plus(KEEP)));
                continue;
            }

            boolean quiet = to.getAlertedAt() != null && to.getAlertedAt().plus(QUIET).isAfter(now.toInstant());
            Instant since = quiet ? to.getAlertedAt() : now.toInstant();
            List<BoardNews> seen = uploads.stream()
                    .filter(n -> names.containsKey(n.getAccountId()) && !hidden.contains(n.getAccountId()))
                    .filter(n -> freshIds.contains(n.getId()) || !n.getAnnouncedAt().isBefore(since))
                    .sorted(Comparator.comparing(BoardNews::getHappenedAt).thenComparing(BoardNews::getId).reversed()).toList();
            if (seen.stream().noneMatch(n -> freshIds.contains(n.getId()))) {
                continue;
            }
            if (!quiet) {
                loud.add(to.getId());
            }
            String first = names.get(seen.getFirst().getAccountId());
            String who = seen.size() == 1 ? first + "님이" : first + "님 외 " + (seen.size() - 1) + "명이";
            out.add(push(to, who + " 러닝을 올렸어요",
                    BoardText.name(board, to.getCustomName(), today) + " · " + names.size() + "명 올림",
                    board.getId() + "-" + since.getEpochSecond(), quiet, now.plus(KEEP)));
        }
        if (!loud.isEmpty()) {
            members.markAlerted(loud, now.toInstant());
        }
        return out;
    }

    /** 함께하는 사람. 내 목록에서 삭제한 사람은 뺀다. */
    private List<BoardMember> friends(Board board) {
        return members.findByBoardId(board.getId()).stream().filter(m -> !m.isRemoved()).toList();
    }

    /** 올린 사람과 칸에 쓴 이름. 경로까지 읽지 않는다. */
    private Map<Long, String> names(Board board) {
        return cells.findNames(board.getId()).stream().collect(Collectors.toMap(CellName::getAccountId, CellName::getName));
    }

    private List<Push> done(Board board, ZonedDateTime now) {
        int filled = (int) cells.countByBoardId(board.getId());
        if (boards.markDone(board.getId(), now.toInstant()) == 0 || filled < Board.MIN_CELLS) {
            return List.of();
        }
        return friends(board).stream()
                .map(m -> push(m, "러너리즈가 완성됐어요", BoardText.count(filled) + " 명의 러닝이 한 장에 모였어요",
                        board.getId() + "-done", false, now.plus(KEEP)))
                .toList();
    }

    /** 아직 안 올린 사람에게만. 밤 9시를 넘겨 도착하지 않게 한다. 하루짜리는 전날에 알릴 것이 없다. */
    private List<Push> closing(Board board, ZonedDateTime now) {
        if (boards.markClosing(board.getId(), now.toInstant()) == 0 || board.getStartDate().equals(board.getEndDate())) {
            return List.of();
        }
        Set<Long> filled = names(board).keySet();
        return friends(board).stream().filter(m -> !filled.contains(m.getAccountId()))
                .map(m -> push(m, "내일 밤 12시까지예요", "내 자리가 아직 비어 있어요", board.getId() + "-closing", false, now.with(NIGHT)))
                .toList();
    }

    private static Push push(BoardMember to, String title, String body, String group, boolean quiet, ZonedDateTime expires) {
        return new Push(to.getAccountId(), title, body, to.getBoardId(), group, quiet, expires.toInstant());
    }
}
