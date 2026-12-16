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
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.mechuri.runary.account.Account;
import com.mechuri.runary.account.AccountRepository;

import tools.jackson.databind.ObjectMapper;

/** 합동 그리기 FRD §2~§10. 규칙은 모두 여기서 판단하고 컨트롤러는 얇게 둔다. */
@Service
class DrawingService {

    static final int MAX_NAME = 10;
    static final int MAX_POINTS = 20000;
    static final int MAX_PHOTO_BYTES = 8 * 1024 * 1024;
    // FRD §8 마감 뒤 30일이 지나면 사진과 좌표를 지운다
    static final int RETENTION_DAYS = 30;
    private static final Pattern DEFAULT_BACKGROUND = Pattern.compile("default-[1-6]");
    // FRD §5 러닝 데이터 모양 네 가지와 크기 세 단계
    static final int MAX_CAPTION = 20;
    static final double MIN_ROUTE_SCALE = 0.5;
    static final double MAX_ROUTE_SCALE = 1.0;
    static final double DEFAULT_ROUTE_SCALE = 0.8;
    // FRD §5 경로 선 스타일: 기본, 네온, 점선
    static final String DEFAULT_ROUTE_STYLE = "plain";
    private static final Set<String> ROUTE_STYLES = Set.of("plain", "neon", "dash");
    private static final Set<String> REASONS = Set.of("INAPPROPRIATE", "HARASSMENT", "PRIVACY", "OTHER");

    record Point(double latitude, double longitude) {}
    record CellRecord(double startedAt, double durationSeconds, double distanceMeters, List<Point> points) {}
    /** 한 줄 글, 경로 크기, 시간·페이스 표시는 생략하면 기본값(글 없음, 0.8, 시간만 켬)이다. */
    record CellRequest(String name, String background, Double cropX, Double cropY, CellRecord record,
                       String caption, Double routeScale, Boolean showTime, Boolean showPace, String routeStyle) {}
    record CellView(int slot, boolean mine, boolean hidden, String name, String background, Double cropX, Double cropY,
                    String photoUrl, CellRecord record, String caption, Double routeScale, Boolean showTime,
                    Boolean showPace, String routeStyle) {}
    record BoardView(String id, Board.Layout layout, LocalDate weekStart, Instant closesAt, boolean closed,
                     int filled, int members, int slots, List<CellView> cells) {}
    record Preview(String inviter, Board.Layout layout, LocalDate weekStart, Instant closesAt, boolean closed,
                   int filled, int members, boolean full, boolean member) {}

    private final BoardRepository boards;
    private final BoardMemberRepository members;
    private final BoardCellRepository cells;
    private final CellReportRepository reports;
    private final AccountHideRepository hides;
    private final AccountRepository accounts;
    private final ObjectMapper json;
    private final Path photoDir;

    DrawingService(BoardRepository boards, BoardMemberRepository members, BoardCellRepository cells,
                   CellReportRepository reports, AccountHideRepository hides, AccountRepository accounts,
                   ObjectMapper json, @Value("${app.photo-dir:./data/photos}") String photoDir) {
        this.boards = boards;
        this.members = members;
        this.cells = cells;
        this.reports = reports;
        this.hides = hides;
        this.accounts = accounts;
        this.json = json;
        this.photoDir = Path.of(photoDir);
    }

    @Transactional
    BoardView create(Long me, Board.Layout layout) {
        if (layout == null) {
            throw new DrawingException(HttpStatus.BAD_REQUEST, "INVALID_LAYOUT");
        }
        Board board = boards.save(new Board(UUID.randomUUID().toString(), layout,
                Board.sundayOf(LocalDate.now(Board.KST)), me));
        members.save(new BoardMember(board.getId(), me));
        return view(board, me);
    }

    @Transactional(readOnly = true)
    Preview preview(Long me, String boardId) {
        Board board = board(boardId);
        int filled = (int) cells.countByBoardId(boardId);
        int memberCount = (int) members.countByBoardId(boardId);
        String inviter = accounts.findById(board.getCreatedBy()).map(Account::getNickname).orElse("");
        return new Preview(inviter, board.getLayout(), board.getWeekStart(), board.closesAt(),
                board.isClosed(Instant.now()), filled, memberCount, memberCount >= Board.MAX_CELLS,
                members.existsByBoardIdAndAccountId(boardId, me));
    }

    @Transactional
    void join(Long me, String boardId) {
        Board board = board(boardId);
        if (members.existsByBoardIdAndAccountId(boardId, me)) {
            return;
        }
        if (board.isClosed(Instant.now())) {
            throw new DrawingException(HttpStatus.CONFLICT, "CLOSED");
        }
        if (members.countByBoardId(boardId) >= Board.MAX_CELLS) {
            throw new DrawingException(HttpStatus.CONFLICT, "FULL");
        }
        try {
            members.saveAndFlush(new BoardMember(boardId, me));
        } catch (DataIntegrityViolationException e) {
            // 동시에 두 번 눌렀다. 먼저 들어간 것이 남아 있다
        }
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
                .map(b -> view(b, me, cellsByBoard.getOrDefault(b.getId(), List.of()), hidden,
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
                json.writeValueAsString(req.record()),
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
        deletePhoto(cell);
        cells.delete(cell);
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

    /** FRD §7 탈퇴하면 내 칸이 지워진다. */
    @Transactional
    void removeAccount(Long accountId) {
        for (BoardCell cell : cells.findByAccountId(accountId)) {
            deletePhoto(cell);
            cells.delete(cell);
        }
        members.deleteByAccountId(accountId);
        hides.deleteByAccountId(accountId);
        hides.deleteByHiddenAccountId(accountId);
    }

    /** FRD §8 마감 30일 뒤 판과 사진을 지운다. */
    @Transactional
    int purgeExpired(LocalDate today) {
        // 마감은 weekStart + 7일 0시. 거기서 30일이 지난 판
        List<Board> expired = boards.findByWeekStartLessThan(today.minusDays(7L + RETENTION_DAYS - 1));
        for (Board board : expired) {
            cells.findByBoardIdOrderBySlot(board.getId()).forEach(this::deletePhoto);
            deleteDirectory(photoDir.resolve(board.getId()));
            cells.deleteByBoardId(board.getId());
            members.deleteByBoardId(board.getId());
            boards.delete(board);
        }
        return expired.size();
    }

    // ---- 내부 ----

    private Board board(String id) {
        return boards.findById(id).orElseThrow(() -> new DrawingException(HttpStatus.NOT_FOUND, "NO_BOARD"));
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
        // FRD §5 이번 주(일~토)에 시작한 기록만 올린다
        Instant start = Instant.ofEpochSecond((long) record.startedAt());
        Instant from = board.getWeekStart().atStartOfDay(Board.KST).toInstant();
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

    private BoardView view(Board board, Long me) {
        return view(board, me, cells.findByBoardIdOrderBySlot(board.getId()), hiddenBy(me),
                (int) members.countByBoardId(board.getId()));
    }

    private Set<Long> hiddenBy(Long me) {
        Set<Long> hidden = new HashSet<>();
        hides.findByAccountId(me).forEach(h -> hidden.add(h.getHiddenAccountId()));
        return hidden;
    }

    /** 이미 가져온 칸, 숨김, 인원으로 응답을 만든다. 여기서는 DB를 다시 조회하지 않는다. */
    private BoardView view(Board board, Long me, List<BoardCell> filled, Set<Long> hidden, int memberCount) {
        List<CellView> views = new ArrayList<>();
        for (BoardCell c : filled) {
            boolean mine = c.getAccountId().equals(me);
            if (!mine && hidden.contains(c.getAccountId())) {
                // 숨긴 사람의 칸은 내용 없이 내려간다(FRD §10)
                views.add(new CellView(c.getSlot(), false, true, null, null, null, null, null, null, null, null, null, null, null));
                continue;
            }
            String photoUrl = c.getPhotoFile() == null ? null
                    : "/boards/" + board.getId() + "/cells/" + c.getSlot() + "/photo";
            views.add(new CellView(c.getSlot(), mine, false, c.getDisplayName(), c.getBackground(), c.getCropX(),
                    c.getCropY(), photoUrl, json.readValue(c.getRecord(), CellRecord.class), c.getCaption(),
                    c.getRouteScale(), c.isShowTime(), c.isShowPace(), c.getRouteStyle()));
        }
        views.sort(Comparator.comparingInt(CellView::slot));
        boolean closed = board.isClosed(Instant.now());
        return new BoardView(board.getId(), board.getLayout(), board.getWeekStart(), board.closesAt(),
                closed, filled.size(), memberCount, slotCount(filled, closed), views);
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
