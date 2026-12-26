package com.mechuri.runary.drawing;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import java.util.stream.Stream;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Limit;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import com.mechuri.runary.account.Account;
import com.mechuri.runary.account.AccountRepository;

import tools.jackson.databind.ObjectMapper;

/** 합동 그리기 FRD §2~§10. 규칙은 모두 여기서 판단하고 컨트롤러는 얇게 둔다. */
@Service
class DrawingService {

    static final int MAX_NAME = 10;
    static final int MAX_POINTS = 20000;
    static final int MAX_PHOTO_BYTES = 8 * 1024 * 1024;
    private static final Pattern DEFAULT_BACKGROUND = Pattern.compile("default-[1-6]");
    // FRD §5 러닝 데이터 모양 네 가지와 크기 세 단계
    static final int MAX_CAPTION = 20;
    static final double MIN_ROUTE_SCALE = 0.5;
    static final double MAX_ROUTE_SCALE = 1.0;
    static final double DEFAULT_ROUTE_SCALE = 0.8;
    static final int MAX_BOARD_NAME = 20;
    static final int MAX_PAGE = 50;
    // 보관함의 작은 그림 하나에 쓰는 점 수
    static final int THUMB_POINTS = 48;
    // FRD §5 경로 프리셋. 앞의 셋은 이미 나간 앱이 보내는 옛 선 모양이다
    static final String DEFAULT_ROUTE_STYLE = "plain";
    private static final Set<String> ROUTE_STYLES = Set.of("plain", "neon", "dash",
            "default-drawing", "light-runner", "trace", "segment-lighting", "spark-particles", "footprint-glow", "quail-runner");
    private static final Set<String> REASONS = Set.of("INAPPROPRIATE", "HARASSMENT", "PRIVACY", "OTHER");

    record Point(double latitude, double longitude) {}
    record CellRecord(double startedAt, double durationSeconds, double distanceMeters, List<Point> points) {}
    /** 한 줄 글, 경로 크기, 시간·페이스 표시는 생략하면 기본값(글 없음, 0.8, 시간만 켬)이다. */
    record CellRequest(String name, String background, Double cropX, Double cropY, CellRecord record,
                       String caption, Double routeScale, Boolean showTime, Boolean showPace, String routeStyle) {}
    record CellView(int slot, boolean mine, boolean hidden, String name, String background, Double cropX, Double cropY,
                    String photoUrl, CellRecord record, String caption, Double routeScale, Boolean showTime,
                    Boolean showPace, String routeStyle, List<CheerView> cheers) {}
    /** 응원 하나(FRD §15). 새것이 앞이다. 숨긴 사람이 보낸 것은 주지 않는다. */
    record CheerView(String name, Cheer.Kind kind, boolean mine) {}
    /** 함께하지만 아직 안 올린 사람. key는 앱이 그날의 문구를 고를 때 쓴다. 계정 번호는 주지 않는다. */
    record Waiting(String key, String name) {}
    /** weekStart와 slots는 이미 나간 앱이 쓴다. waiting, myKey, nextBoardId는 하나를 열 때만 채운다. */
    record BoardView(String id, Board.Layout layout, String name, LocalDate startDate, LocalDate endDate, LocalDate weekStart,
                     Instant closesAt, boolean closed, int filled, int members, int slots, List<CellView> cells,
                     List<Waiting> waiting, String myKey, String nextBoardId) {}
    record Preview(String inviter, Board.Layout layout, String name, LocalDate startDate, LocalDate endDate, LocalDate weekStart,
                   Instant closesAt, boolean closed, int filled, int members, boolean full, boolean member) {}
    /** 보관함의 작은 그림 한 줄. 경로는 점을 줄여서 준다. */
    record Thumb(int slot, String background, Double cropX, Double cropY, String photoUrl, String routeStyle, List<Point> points) {}
    record BoardSummary(String id, String name, LocalDate startDate, LocalDate endDate, Instant closesAt, boolean closed,
                        int filled, int members, boolean mine, int newCheers, List<Thumb> thumbs) {}
    record BoardPage(List<BoardSummary> ongoing, List<BoardSummary> ended, String next) {}
    record Again(BoardView board, boolean created) {}

    private final BoardRepository boards;
    private final BoardMemberRepository members;
    private final BoardCellRepository cells;
    private final CheerRepository cheers;
    private final BoardNewsRepository news;
    private final CellReportRepository reports;
    private final AccountHideRepository hides;
    private final AccountRepository accounts;
    private final ObjectMapper json;
    private final Path photoDir;
    private final TransactionTemplate tx;

    DrawingService(BoardRepository boards, BoardMemberRepository members, BoardCellRepository cells,
                   CheerRepository cheers, BoardNewsRepository news, CellReportRepository reports, AccountHideRepository hides, AccountRepository accounts,
                   ObjectMapper json, @Value("${app.photo-dir:./data/photos}") String photoDir,
                   PlatformTransactionManager transactions) {
        this.boards = boards;
        this.members = members;
        this.cells = cells;
        this.cheers = cheers;
        this.news = news;
        this.reports = reports;
        this.hides = hides;
        this.accounts = accounts;
        this.json = json;
        this.photoDir = Path.of(photoDir);
        this.tx = new TransactionTemplate(transactions);
    }

    @Transactional
    BoardView create(Long me, Board.Layout layout, String name, LocalDate startDate, LocalDate endDate) {
        if (layout == null) {
            throw new DrawingException(HttpStatus.BAD_REQUEST, "INVALID_LAYOUT");
        }
        Board board = boards.save(newBoard(me, layout, name, startDate, endDate, null));
        members.save(new BoardMember(board.getId(), me));
        return view(board, me);
    }

    /** 기간을 비우면 이번 주(일요일부터 토요일까지)다. 시작하는 날과 길이는 제한하지 않는다(FRD §2 기간). */
    private Board newBoard(Long me, Board.Layout layout, String name, LocalDate startDate, LocalDate endDate, String previousBoardId) {
        LocalDate today = LocalDate.now(Board.KST);
        LocalDate start = startDate == null ? Board.sundayOf(today) : startDate;
        LocalDate end = endDate == null ? start.plusDays(6) : endDate;
        if (end.isBefore(start) || end.isBefore(today)) {
            throw new DrawingException(HttpStatus.BAD_REQUEST, "INVALID_PERIOD");
        }
        return new Board(UUID.randomUUID().toString(), layout, boardName(name), start, end, previousBoardId, me);
    }

    /** 앞뒤 공백을 걷고, 비었으면 null. 20자까지다(FRD §2 이름). */
    private static String boardName(String raw) {
        String name = caption(raw);
        if (name != null && name.codePointCount(0, name.length()) > MAX_BOARD_NAME) {
            throw new DrawingException(HttpStatus.BAD_REQUEST, "INVALID_BOARD_NAME");
        }
        return name;
    }

    @Transactional
    BoardView rename(Long me, String boardId, String name) {
        Board board = board(boardId);
        member(boardId, me).setCustomName(boardName(name));
        return view(board, me);
    }

    @Transactional(readOnly = true)
    Preview preview(Long me, String boardId) {
        Board board = board(boardId);
        int filled = (int) cells.countByBoardId(boardId);
        List<BoardMember> all = members.findByBoardId(boardId);
        return new Preview(inviter(board, all), board.getLayout(), board.getName(), board.getStartDate(), board.getEndDate(),
                board.getWeekStart(), board.closesAt(), board.isClosed(Instant.now()), filled, all.size(),
                all.size() >= Board.MAX_CELLS, me != null && all.stream().anyMatch(m -> m.getAccountId().equals(me)));
    }

    /** 처음 만든 사람의 닉네임. 나갔거나 탈퇴했으면 남은 사람 가운데 가장 먼저 들어온 사람이다(FRD §3). */
    private String inviter(Board board, List<BoardMember> all) {
        Long who = all.stream().map(BoardMember::getAccountId).filter(board.getCreatedBy()::equals).findFirst()
                .or(() -> all.stream()
                        .min(Comparator.comparing(BoardMember::getJoinedAt, Comparator.nullsFirst(Comparator.naturalOrder()))
                                .thenComparing(BoardMember::getId))
                        .map(BoardMember::getAccountId))
                .orElse(board.getCreatedBy());
        return accounts.findById(who).map(Account::getNickname).orElse("");
    }

    /** 동시에 두 번 눌러 늦은 쪽은 저장이 거절된다. 거래를 새로 열면 이미 들어가 있는 것을 본다. */
    void join(Long me, String boardId) {
        try {
            tx.executeWithoutResult(s -> enter(me, boardId));
        } catch (DataIntegrityViolationException e) {
            tx.executeWithoutResult(s -> enter(me, boardId));
        }
    }

    private void enter(Long me, String boardId) {
        Board board = board(boardId);
        Optional<BoardMember> already = members.findByBoardIdAndAccountId(boardId, me);
        if (already.isPresent()) {
            // 내 목록에서 지웠던 것을 링크로 다시 열면 목록에 돌아온다(FRD §3)
            already.get().setRemovedAt(null);
            return;
        }
        if (board.isClosed(Instant.now())) {
            throw new DrawingException(HttpStatus.CONFLICT, "CLOSED");
        }
        if (members.countByBoardId(boardId) >= Board.MAX_CELLS) {
            throw new DrawingException(HttpStatus.CONFLICT, "FULL");
        }
        members.saveAndFlush(new BoardMember(boardId, me));
    }

    @Transactional(readOnly = true)
    BoardView get(Long me, String boardId) {
        Board board = board(boardId);
        requireMember(boardId, me);
        return view(board, me);
    }

    /**
     * 이번 주에 내가 참여한 함께 그리기. 보관함 카드가 쓴다(FRD §1).
     * 운영 DB가 멀고 느려서 개수와 상관없이 조회 4번(목록, 칸, 인원, 숨김)으로 끝낸다(2026-12-16).
     */
    @Transactional(readOnly = true)
    List<BoardView> mineThisWeek(Long me) {
        LocalDate week = Board.sundayOf(LocalDate.now(Board.KST));
        List<Board> joined = boards.findJoined(me, week);
        if (joined.isEmpty()) {
            return List.of();
        }
        List<String> ids = joined.stream().map(Board::getId).toList();
        Map<String, List<BoardCell>> cellsByBoard = new HashMap<>();
        for (BoardCell c : cells.findByBoardIdInOrderBySlot(ids)) {
            cellsByBoard.computeIfAbsent(c.getBoardId(), k -> new ArrayList<>()).add(c);
        }
        Map<String, Long> memberCounts = new HashMap<>();
        members.countByBoardIds(ids).forEach(m -> memberCounts.put(m.getBoardId(), m.getCount()));
        Set<Long> hidden = hiddenBy(me);
        return joined.stream()
                .map(b -> view(b, me, b.getName(), cellsByBoard.getOrDefault(b.getId(), List.of()), hidden, Map.of(),
                        memberCounts.getOrDefault(b.getId(), 0L).intValue()))
                .toList();
    }

    @Transactional
    BoardView fill(Long me, String boardId, int slot, CellRequest req) {
        Board board = board(boardId);
        requireMember(boardId, me);
        if (board.isClosed(Instant.now())) {
            throw new DrawingException(HttpStatus.CONFLICT, "CLOSED");
        }
        validate(board, slot, req);
        Optional<BoardCell> mine = cells.findByBoardIdAndAccountId(boardId, me);
        if (mine.isPresent() && mine.get().getSlot() != slot) {
            throw new DrawingException(HttpStatus.CONFLICT, "ALREADY_HAS_CELL");
        }
        // FRD §5 칸은 고르지 않는다. 처음 채우는 사람은 올린 순서대로 가장 위의 빈 칸이 배정된다(2026-12-14).
        // 내 칸의 기록과 배경은 마감 전까지 언제든 바꿀 수 있다(2026-12-14 결정)
        BoardCell cell = mine.orElseGet(() -> new BoardCell(boardId, nextSlot(boardId), me));
        boolean photo = req.background().equals("photo");
        if (!photo) {
            deletePhoto(cell);
            cell.setPhotoFile(null);
        }
        cell.fill(req.name().trim(), req.background(), photo ? req.cropX() : null, photo ? req.cropY() : null,
                json.writeValueAsString(shapeOf(req.record())),
                caption(req.caption()),
                req.routeScale() == null ? DEFAULT_ROUTE_SCALE : req.routeScale(),
                req.showTime() == null || req.showTime(), req.showPace() != null && req.showPace(),
                req.routeStyle() == null ? DEFAULT_ROUTE_STYLE : req.routeStyle());
        try {
            cells.saveAndFlush(cell);
        } catch (DataIntegrityViolationException e) {
            throw new DrawingException(HttpStatus.CONFLICT, "SLOT_TAKEN");
        }
        return view(board, me);
    }

    @Transactional
    void uploadPhoto(Long me, String boardId, int slot, byte[] bytes) {
        Board board = board(boardId);
        requireMember(boardId, me);
        if (board.isClosed(Instant.now())) {
            throw new DrawingException(HttpStatus.CONFLICT, "CLOSED");
        }
        BoardCell cell = cells.findByBoardIdAndSlot(boardId, slot)
                .filter(c -> c.getAccountId().equals(me))
                .orElseThrow(() -> new DrawingException(HttpStatus.NOT_FOUND, "NO_CELL"));
        if (!cell.getBackground().equals("photo")) {
            throw new DrawingException(HttpStatus.CONFLICT, "NOT_PHOTO_BACKGROUND");
        }
        if (bytes == null || bytes.length == 0 || bytes.length > MAX_PHOTO_BYTES) {
            throw new DrawingException(HttpStatus.BAD_REQUEST, "INVALID_PHOTO");
        }
        String ext = extensionOf(bytes);
        if (ext == null) {
            throw new DrawingException(HttpStatus.BAD_REQUEST, "INVALID_PHOTO");
        }
        deletePhoto(cell);
        String file = boardId + "/" + slot + "-" + UUID.randomUUID() + "." + ext;
        try {
            Path target = photoDir.resolve(file);
            Files.createDirectories(target.getParent());
            Files.write(target, bytes);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        cell.setPhotoFile(file);
        cells.save(cell);
    }

    /** 사진 파일과 내용 형식. 판에 참여한 사람만 받는다. */
    @Transactional(readOnly = true)
    Photo photo(Long me, String boardId, int slot) {
        board(boardId);
        requireMember(boardId, me);
        BoardCell cell = cells.findByBoardIdAndSlot(boardId, slot)
                .filter(c -> c.getPhotoFile() != null)
                .orElseThrow(() -> new DrawingException(HttpStatus.NOT_FOUND, "NO_PHOTO"));
        if (!cell.getAccountId().equals(me) && hides.existsByAccountIdAndHiddenAccountId(me, cell.getAccountId())) {
            throw new DrawingException(HttpStatus.NOT_FOUND, "NO_PHOTO");
        }
        try {
            byte[] bytes = Files.readAllBytes(photoDir.resolve(cell.getPhotoFile()));
            return new Photo(bytes, cell.getPhotoFile().endsWith("png") ? "image/png" : "image/jpeg");
        } catch (IOException e) {
            throw new DrawingException(HttpStatus.NOT_FOUND, "NO_PHOTO");
        }
    }

    record Photo(byte[] bytes, String contentType) {}

    /** FRD §7 내 칸 빼기는 마감 뒤나 4칸이 다 찬 뒤에도 할 수 있다. */
    @Transactional
    void remove(Long me, String boardId, int slot) {
        board(boardId);
        requireMember(boardId, me);
        BoardCell cell = cells.findByBoardIdAndSlot(boardId, slot)
                .filter(c -> c.getAccountId().equals(me))
                .orElseThrow(() -> new DrawingException(HttpStatus.NOT_FOUND, "NO_CELL"));
        deleteCell(cell);
    }

    /** 응원과 사진까지 함께 지운다. */
    private void deleteCell(BoardCell cell) {
        cheers.deleteByCellId(cell.getId());
        deletePhoto(cell);
        cells.delete(cell);
    }

    /** FRD §15 한 사람이 러닝 하나에 하나. 다른 말을 누르면 바뀐다. 끝난 뒤에도 보낼 수 있다. */
    void cheer(Long me, String boardId, int slot, String kind) {
        Cheer.Kind to = Stream.of(Cheer.Kind.values()).filter(k -> k.name().equals(kind)).findFirst()
                .orElseThrow(() -> new DrawingException(HttpStatus.BAD_REQUEST, "INVALID_CHEER"));
        try {
            tx.executeWithoutResult(s -> send(me, boardId, slot, to));
        } catch (DataIntegrityViolationException e) {
            // 동시에 두 번 눌렀거나 그사이 칸이 지워졌다. 지금 모습을 보고 다시 한다
            tx.executeWithoutResult(s -> send(me, boardId, slot, to));
        }
    }

    private void send(Long me, String boardId, int slot, Cheer.Kind kind) {
        BoardCell cell = friendCell(me, boardId, slot);
        Cheer cheer = cheers.findByCellIdAndAccountId(cell.getId(), me).orElseGet(() -> new Cheer(cell.getId(), me, kind));
        cheer.change(kind);
        cheers.saveAndFlush(cheer);
    }

    @Transactional
    void takeCheer(Long me, String boardId, int slot) {
        cheers.take(friendCell(me, boardId, slot).getId(), me);
    }

    @Transactional
    BoardView seeCheers(Long me, String boardId) {
        Board board = board(boardId);
        requireMember(boardId, me);
        cells.findByBoardIdAndAccountId(boardId, me).ifPresent(c -> cheers.markSeen(c.getId(), Instant.now()));
        return view(board, me);
    }

    /** 응원할 수 있는 칸. 내 것이 아니고, 숨기지 않은 친구의 것이다. */
    private BoardCell friendCell(Long me, String boardId, int slot) {
        board(boardId);
        requireMember(boardId, me);
        BoardCell cell = cells.findByBoardIdAndSlot(boardId, slot)
                .filter(c -> !hides.existsByAccountIdAndHiddenAccountId(me, c.getAccountId()))
                .orElseThrow(() -> new DrawingException(HttpStatus.NOT_FOUND, "NO_CELL"));
        if (cell.getAccountId().equals(me)) {
            throw new DrawingException(HttpStatus.BAD_REQUEST, "OWN_CELL");
        }
        return cell;
    }

    @Transactional
    void report(Long me, String boardId, int slot, String reason) {
        board(boardId);
        requireMember(boardId, me);
        if (reason == null || !REASONS.contains(reason)) {
            throw new DrawingException(HttpStatus.BAD_REQUEST, "INVALID_REASON");
        }
        BoardCell cell = cells.findByBoardIdAndSlot(boardId, slot)
                .orElseThrow(() -> new DrawingException(HttpStatus.NOT_FOUND, "NO_CELL"));
        if (cell.getAccountId().equals(me)) {
            throw new DrawingException(HttpStatus.BAD_REQUEST, "OWN_CELL");
        }
        reports.save(new CellReport(boardId, slot, cell.getAccountId(), me, reason));
    }

    @Transactional
    void hideCell(Long me, String boardId, int slot, boolean hide) {
        board(boardId);
        requireMember(boardId, me);
        BoardCell cell = cells.findByBoardIdAndSlot(boardId, slot)
                .orElseThrow(() -> new DrawingException(HttpStatus.NOT_FOUND, "NO_CELL"));
        Long other = cell.getAccountId();
        if (other.equals(me)) {
            throw new DrawingException(HttpStatus.BAD_REQUEST, "OWN_CELL");
        }
        if (hide && !hides.existsByAccountIdAndHiddenAccountId(me, other)) {
            hides.save(new AccountHide(me, other));
        } else if (!hide) {
            hides.findByAccountId(me).stream().filter(h -> h.getHiddenAccountId().equals(other)).forEach(hides::delete);
        }
    }

    /** FRD §7 나가기. 내 칸과 사진, 주고받은 응원, 자리가 사라진다. 아무도 남지 않으면 지운다. */
    @Transactional
    void leave(Long me, String boardId) {
        Board board = board(boardId);
        BoardMember member = member(boardId, me);
        if (board.isClosed(Instant.now())) {
            throw new DrawingException(HttpStatus.CONFLICT, "CLOSED");
        }
        cheers.deleteSentIn(boardId, me);
        news.deleteBy(boardId, me);
        cells.findByBoardIdAndAccountId(boardId, me).ifPresent(this::deleteCell);
        members.delete(member);
        members.flush();
        deleteIfAbandoned(board);
    }

    /** FRD §1 끝난 것을 내 목록에서만 지운다. 친구들에게는 그대로 남고, 모두 지웠으면 서버에서도 지운다. */
    @Transactional
    void removeFromList(Long me, String boardId) {
        Board board = board(boardId);
        BoardMember member = member(boardId, me);
        if (!board.isClosed(Instant.now())) {
            throw new DrawingException(HttpStatus.CONFLICT, "STILL_OPEN");
        }
        member.setRemovedAt(Instant.now());
        deleteIfAbandoned(board);
    }

    private void deleteIfAbandoned(Board board) {
        if (members.findByBoardId(board.getId()).stream().allMatch(BoardMember::isRemoved)) {
            deleteBoard(board);
        }
    }

    private void deleteBoard(Board board) {
        cells.findByBoardIdOrderBySlot(board.getId()).forEach(this::deletePhoto);
        deleteDirectory(photoDir.resolve(board.getId()));
        cheers.deleteByBoardId(board.getId());
        news.deleteByBoardId(board.getId());
        cells.deleteByBoardId(board.getId());
        members.deleteByBoardId(board.getId());
        boards.delete(board);
    }

    /**
     * FRD §8 같은 친구들과 한 번 더. 하나에서 하나만 이어지게 previousBoardId를 유일하게 둔다.
     * 동시에 눌러 늦은 쪽은 저장이 거절되므로, 거래를 새로 열어 먼저 만들어진 것을 돌려준다.
     */
    Again again(Long me, String boardId, String name, LocalDate startDate, LocalDate endDate) {
        try {
            return tx.execute(s -> startAgain(me, boardId, name, startDate, endDate));
        } catch (DataIntegrityViolationException e) {
            return tx.execute(s -> startAgain(me, boardId, name, startDate, endDate));
        }
    }

    private Again startAgain(Long me, String boardId, String name, LocalDate startDate, LocalDate endDate) {
        Board before = board(boardId);
        requireMember(boardId, me);
        if (!before.isClosed(Instant.now())) {
            throw new DrawingException(HttpStatus.CONFLICT, "STILL_OPEN");
        }
        Optional<Board> started = boards.findByPreviousBoardId(boardId);
        if (started.isPresent() && members.existsByBoardIdAndAccountId(started.get().getId(), me)) {
            return new Again(view(started.get(), me), false);
        }
        // 어느 한쪽이라도 숨긴 사이면 넣지 않는다. 나간 사람과 탈퇴한 사람은 이미 참여자가 아니다
        Set<Long> apart = hiddenBy(me);
        hides.findByHiddenAccountId(me).forEach(h -> apart.add(h.getAccountId()));
        // 다른 친구가 먼저 시작했지만 나는 들어 있지 않은 때(숨긴 사이 등)는 이어지지 않은 새것으로 시작한다
        Board board = boards.saveAndFlush(newBoard(me, before.getLayout(), name, startDate, endDate,
                started.isPresent() ? null : boardId));
        members.save(new BoardMember(board.getId(), me));
        members.findByBoardId(boardId).stream().map(BoardMember::getAccountId)
                .filter(id -> !id.equals(me) && !apart.contains(id))
                .forEach(id -> members.save(new BoardMember(board.getId(), id)));
        members.flush();
        return new Again(view(board, me), true);
    }

    /** FRD §1 보관함. 개수가 늘어도 조회 횟수는 같다. */
    @Transactional(readOnly = true)
    BoardPage mine(Long me, String before, int limit) {
        int size = Math.clamp(limit, 1, MAX_PAGE);
        LocalDate today = LocalDate.now(Board.KST);
        // 첫 묶음은 앞으로 올 어떤 날보다도 늦은 곳에서 시작한다
        LocalDate beforeDate = LocalDate.of(9999, 12, 31);
        String beforeId = "";
        if (before != null) {
            try {
                beforeDate = LocalDate.parse(before.substring(0, 10));
                beforeId = before.substring(11);
            } catch (RuntimeException e) {
                throw new DrawingException(HttpStatus.BAD_REQUEST, "INVALID_CURSOR");
            }
        }
        List<Board> ongoing = before == null ? boards.findOngoing(me, today) : List.of();
        List<Board> ended = boards.findEnded(me, today, beforeDate, beforeId, Limit.of(size + 1));
        boolean more = ended.size() > size;
        List<Board> page = more ? ended.subList(0, size) : ended;

        List<String> ids = Stream.concat(ongoing.stream(), page.stream()).map(Board::getId).toList();
        if (ids.isEmpty()) {
            return new BoardPage(List.of(), List.of(), null);
        }
        Map<String, List<BoardCell>> cellsByBoard = new HashMap<>();
        cells.findByBoardIdInOrderBySlot(ids).forEach(c -> cellsByBoard.computeIfAbsent(c.getBoardId(), k -> new ArrayList<>()).add(c));
        Map<String, Long> memberCounts = new HashMap<>();
        members.countByBoardIds(ids).forEach(m -> memberCounts.put(m.getBoardId(), m.getCount()));
        Map<String, String> names = new HashMap<>();
        members.findByAccountIdAndBoardIdIn(me, ids).forEach(m -> names.put(m.getBoardId(), m.getCustomName()));
        Map<String, Long> newCheers = new HashMap<>();
        cheers.countNew(me, ids).forEach(c -> newCheers.put(c.getBoardId(), c.getCount()));
        Set<Long> hidden = hiddenBy(me);
        java.util.function.Function<Board, BoardSummary> summary = b -> summary(b, me, names.get(b.getId()),
                cellsByBoard.getOrDefault(b.getId(), List.of()), memberCounts.getOrDefault(b.getId(), 0L).intValue(),
                newCheers.getOrDefault(b.getId(), 0L).intValue(), hidden);
        Board last = more ? page.getLast() : null;
        return new BoardPage(ongoing.stream().map(summary).toList(), page.stream().map(summary).toList(),
                last == null ? null : last.getStartDate() + "_" + last.getId());
    }

    private BoardSummary summary(Board board, Long me, String customName, List<BoardCell> filled, int memberCount,
                                 int newCheers, Set<Long> hidden) {
        List<Thumb> thumbs = filled.stream()
                .filter(c -> c.getAccountId().equals(me) || !hidden.contains(c.getAccountId()))
                .map(c -> new Thumb(c.getSlot(), c.getBackground(), c.getCropX(), c.getCropY(), photoUrl(c), c.getRouteStyle(),
                        RouteShape.thin(record(c).points(), THUMB_POINTS)))
                .toList();
        return new BoardSummary(board.getId(), customName == null ? board.getName() : customName, board.getStartDate(),
                board.getEndDate(), board.closesAt(), board.isClosed(Instant.now()), filled.size(), memberCount,
                filled.stream().anyMatch(c -> c.getAccountId().equals(me)), newCheers, thumbs);
    }

    /** 이전 서버가 넣어 기간이 비어 있는 것을 한 주로 채운다. */
    @Transactional
    void fillMissingPeriods() {
        boards.findWithoutPeriod().forEach(b -> b.setPeriod(b.getStartDate(), b.getEndDate()));
    }

    /** 실제 좌표가 남아 있는 경로를 모양으로 바꾼다. 한 번에 50개씩 나눠 저장한다. */
    int convertRealRoutes() {
        int total = 0;
        while (true) {
            Integer changed = tx.execute(s -> {
                List<BoardCell> batch = cells.findWithRealRoute(Limit.of(50));
                batch.forEach(c -> c.setRecord(json.writeValueAsString(record(c)), true));
                return batch.size();
            });
            if (changed == null || changed == 0) {
                return total;
            }
            total += changed;
        }
    }

    /** FRD §7 탈퇴하면 내 칸과 주고받은 응원이 지워진다. */
    @Transactional
    void removeAccount(Long accountId) {
        cheers.deleteSentBy(accountId);
        news.deleteByAccountId(accountId);
        cells.findByAccountId(accountId).forEach(this::deleteCell);
        members.deleteByAccountId(accountId);
        hides.deleteByAccountId(accountId);
        hides.deleteByHiddenAccountId(accountId);
    }

    /** FRD §8 끝난 판도 계속 보관한다. 모두 나갔거나, 목록에서 지웠거나, 탈퇴한 것만 사진과 함께 지운다. */
    @Transactional
    int purgeAbandoned() {
        List<Board> abandoned = boards.findAbandoned();
        abandoned.forEach(this::deleteBoard);
        return abandoned.size();
    }

    // ---- 내부 ----

    private Board board(String id) {
        return boards.findById(id).orElseThrow(() -> new DrawingException(HttpStatus.NOT_FOUND, "NO_BOARD"));
    }

    private BoardMember member(String boardId, Long me) {
        return members.findByBoardIdAndAccountId(boardId, me)
                .orElseThrow(() -> new DrawingException(HttpStatus.FORBIDDEN, "NOT_MEMBER"));
    }

    private void requireMember(String boardId, Long me) {
        if (!members.existsByBoardIdAndAccountId(boardId, me)) {
            throw new DrawingException(HttpStatus.FORBIDDEN, "NOT_MEMBER");
        }
    }

    private void validate(Board board, int slot, CellRequest req) {
        if (slot < 0 || slot >= Board.MAX_CELLS || req == null || req.name() == null || req.background() == null
                || req.record() == null || req.record().points() == null) {
            throw new DrawingException(HttpStatus.BAD_REQUEST, "INVALID_CELL");
        }
        String name = req.name().trim();
        if (name.isEmpty() || name.codePointCount(0, name.length()) > MAX_NAME) {
            throw new DrawingException(HttpStatus.BAD_REQUEST, "INVALID_NAME");
        }
        String caption = caption(req.caption());
        if (caption != null && caption.codePointCount(0, caption.length()) > MAX_CAPTION) {
            throw new DrawingException(HttpStatus.BAD_REQUEST, "INVALID_CAPTION");
        }
        if (req.routeScale() != null && !(req.routeScale() >= MIN_ROUTE_SCALE && req.routeScale() <= MAX_ROUTE_SCALE)) {
            throw new DrawingException(HttpStatus.BAD_REQUEST, "INVALID_ROUTE_SCALE");
        }
        if (req.routeStyle() != null && !ROUTE_STYLES.contains(req.routeStyle())) {
            throw new DrawingException(HttpStatus.BAD_REQUEST, "INVALID_ROUTE_STYLE");
        }
        boolean photo = req.background().equals("photo");
        if (!photo && !DEFAULT_BACKGROUND.matcher(req.background()).matches()) {
            throw new DrawingException(HttpStatus.BAD_REQUEST, "INVALID_BACKGROUND");
        }
        if (photo && (!inUnit(req.cropX()) || !inUnit(req.cropY()))) {
            throw new DrawingException(HttpStatus.BAD_REQUEST, "INVALID_CROP");
        }
        CellRecord record = req.record();
        if (record.points().isEmpty() || record.points().size() > MAX_POINTS) {
            throw new DrawingException(HttpStatus.BAD_REQUEST, "INVALID_RECORD");
        }
        // FRD §5 고른 기간에 시작한 기록만 올린다. 코드 이름은 이미 나간 앱이 알아보게 그대로 둔다
        Instant start = Instant.ofEpochSecond((long) record.startedAt());
        Instant from = board.getStartDate().atStartOfDay(Board.KST).toInstant();
        if (start.isBefore(from) || !start.isBefore(board.closesAt())) {
            throw new DrawingException(HttpStatus.BAD_REQUEST, "OUT_OF_WEEK");
        }
    }

    /** 앞뒤 공백을 걷고, 비었으면 null. */
    private static String caption(String raw) {
        if (raw == null) return null;
        String t = raw.trim();
        return t.isEmpty() ? null : t;
    }

    private static boolean inUnit(Double v) {
        return v != null && v >= 0 && v <= 1;
    }

    /** 하나를 열 때의 응답. 아직 안 올린 사람과 이어진 다음 것까지 담는다. */
    private BoardView view(Board board, Long me) {
        List<BoardCell> filled = cells.findByBoardIdOrderBySlot(board.getId());
        List<BoardMember> all = members.findByBoardId(board.getId());
        Set<Long> hidden = hiddenBy(me);
        Optional<BoardMember> mine = all.stream().filter(m -> m.getAccountId().equals(me)).findFirst();
        String name = mine.map(BoardMember::getCustomName).orElse(board.getName());
        BoardView v = view(board, me, name, filled, hidden, cheersOn(filled, me, hidden), all.size());
        String next = v.closed() ? boards.findByPreviousBoardId(board.getId()).map(Board::getId)
                .filter(id -> members.existsByBoardIdAndAccountId(id, me)).orElse(null) : null;
        return new BoardView(v.id(), v.layout(), v.name(), v.startDate(), v.endDate(), v.weekStart(), v.closesAt(), v.closed(),
                v.filled(), v.members(), v.slots(), v.cells(), waiting(me, filled, all, hidden),
                mine.map(DrawingService::keyOf).orElse(null), next);
    }

    /** 칸마다 받은 응원. 보낸 사람은 여기서 쓰는 이름으로, 아직 안 올렸으면 닉네임으로 보인다. */
    private Map<Long, List<CheerView>> cheersOn(List<BoardCell> filled, Long me, Set<Long> hidden) {
        List<Cheer> sent = filled.isEmpty() ? List.of()
                : cheers.findByCellIdInOrderBySentAtDescIdDesc(filled.stream().map(BoardCell::getId).toList());
        Map<Long, String> names = new HashMap<>();
        filled.forEach(c -> names.put(c.getAccountId(), c.getDisplayName()));
        List<Long> unnamed = sent.stream().map(Cheer::getAccountId).filter(id -> !names.containsKey(id)).distinct().toList();
        if (!unnamed.isEmpty()) {
            accounts.findAllById(unnamed).forEach(a -> names.put(a.getId(), a.getNickname()));
        }
        Map<Long, List<CheerView>> byCell = new HashMap<>();
        sent.stream().filter(c -> !hidden.contains(c.getAccountId()) && names.get(c.getAccountId()) != null)
                .forEach(c -> byCell.computeIfAbsent(c.getCellId(), k -> new ArrayList<>())
                        .add(new CheerView(names.get(c.getAccountId()), c.getKind(), c.getAccountId().equals(me))));
        return byCell;
    }

    /** 빈 자리의 문구를 고르는 값. 내 자리도 친구들에게 보이는 것과 같은 문구가 되도록 내 것도 준다. */
    private static String keyOf(BoardMember m) {
        return String.valueOf(m.getId());
    }

    private List<Waiting> waiting(Long me, List<BoardCell> filled, List<BoardMember> all, Set<Long> hidden) {
        Set<Long> done = new HashSet<>();
        filled.forEach(c -> done.add(c.getAccountId()));
        List<BoardMember> left = all.stream()
                .filter(m -> !m.getAccountId().equals(me) && !done.contains(m.getAccountId()) && !hidden.contains(m.getAccountId()))
                .sorted(Comparator.comparing(BoardMember::getId)).toList();
        Map<Long, String> nicknames = new HashMap<>();
        accounts.findAllById(left.stream().map(BoardMember::getAccountId).toList()).forEach(a -> nicknames.put(a.getId(), a.getNickname()));
        return left.stream().map(m -> new Waiting(keyOf(m), nicknames.get(m.getAccountId())))
                .filter(w -> w.name() != null).toList();
    }

    /**
     * 사진을 바꾸면 주소도 바뀐다. 앱은 주소로 사진을 기억해서, 같은 주소면 바꾸기 전 사진을 계속 보인다.
     * 파일 이름은 {@code 판/칸-무작위.확장자}라 무작위 앞부분을 붙인다.
     */
    private static String photoUrl(BoardCell c) {
        String file = c.getPhotoFile();
        if (file == null) {
            return null;
        }
        int from = file.indexOf('-', file.lastIndexOf('/')) + 1;
        String version = file.substring(from, Math.min(file.length(), from + 8));
        return "/boards/" + c.getBoardId() + "/cells/" + c.getSlot() + "/photo?v=" + version;
    }

    /** 저장된 기록. 아직 바꾸지 않은 옛 행이라도 실제 좌표는 밖으로 나가지 않는다. */
    private CellRecord record(BoardCell c) {
        CellRecord r = json.readValue(c.getRecord(), CellRecord.class);
        return c.isShapeOnly() ? r : shapeOf(r);
    }

    private static CellRecord shapeOf(CellRecord r) {
        return new CellRecord(r.startedAt(), r.durationSeconds(), r.distanceMeters(), RouteShape.of(r.points()));
    }

    private Set<Long> hiddenBy(Long me) {
        Set<Long> hidden = new HashSet<>();
        hides.findByAccountId(me).forEach(h -> hidden.add(h.getHiddenAccountId()));
        return hidden;
    }

    /** 이미 가져온 칸, 숨김, 응원, 인원으로 응답을 만든다. 여기서는 DB를 다시 조회하지 않는다. */
    private BoardView view(Board board, Long me, String name, List<BoardCell> filled, Set<Long> hidden,
                           Map<Long, List<CheerView>> cheersByCell, int memberCount) {
        List<CellView> views = new ArrayList<>();
        for (BoardCell c : filled) {
            boolean mine = c.getAccountId().equals(me);
            if (!mine && hidden.contains(c.getAccountId())) {
                // 숨긴 사람의 칸은 내용 없이 내려간다(FRD §10)
                views.add(new CellView(c.getSlot(), false, true, null, null, null, null, null, null, null, null, null, null, null, List.of()));
                continue;
            }
            views.add(new CellView(c.getSlot(), mine, false, c.getDisplayName(), c.getBackground(), c.getCropX(),
                    c.getCropY(), photoUrl(c), record(c), c.getCaption(),
                    c.getRouteScale(), c.isShowTime(), c.isShowPace(), c.getRouteStyle(),
                    cheersByCell.getOrDefault(c.getId(), List.of())));
        }
        views.sort(Comparator.comparingInt(CellView::slot));
        boolean closed = board.isClosed(Instant.now());
        return new BoardView(board.getId(), board.getLayout(), name, board.getStartDate(), board.getEndDate(), board.getWeekStart(),
                board.closesAt(), closed, filled.size(), memberCount, slotCount(filled, closed), views, null, null, null);
    }

    /**
     * 그릴 칸 수: 채워진 칸들과, 열려 있으면 그 바로 아래 새로 채울 빈 칸 하나. 최대 10칸이다.
     * 사람이 빠져도 이미 채워진 칸은 사라지지 않게 가장 큰 칸 번호까지는 보인다.
     */
    private static int slotCount(List<BoardCell> filled, boolean closed) {
        int highest = filled.stream().mapToInt(BoardCell::getSlot).max().orElse(-1);
        return Math.min(Board.MAX_CELLS, highest + 1 + (closed ? 0 : 1));
    }

    /** 가장 위의 빈 칸 번호. 칸을 빼서 생긴 빈자리도 여기서 다시 채워진다. */
    private int nextSlot(String boardId) {
        java.util.Set<Integer> used = new java.util.HashSet<>();
        cells.findByBoardIdOrderBySlot(boardId).forEach(c -> used.add(c.getSlot()));
        int slot = 0;
        while (used.contains(slot)) {
            slot++;
        }
        return slot;
    }

    private void deletePhoto(BoardCell cell) {
        if (cell.getPhotoFile() == null) {
            return;
        }
        try {
            Files.deleteIfExists(photoDir.resolve(cell.getPhotoFile()));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private void deleteDirectory(Path dir) {
        if (!Files.exists(dir)) {
            return;
        }
        try (Stream<Path> walk = Files.walk(dir)) {
            walk.sorted(Comparator.reverseOrder()).forEach(p -> p.toFile().delete());
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private static String extensionOf(byte[] b) {
        if (b.length > 3 && (b[0] & 0xFF) == 0xFF && (b[1] & 0xFF) == 0xD8 && (b[2] & 0xFF) == 0xFF) {
            return "jpg";
        }
        if (b.length > 4 && (b[0] & 0xFF) == 0x89 && b[1] == 'P' && b[2] == 'N' && b[3] == 'G') {
            return "png";
        }
        return null;
    }
}
