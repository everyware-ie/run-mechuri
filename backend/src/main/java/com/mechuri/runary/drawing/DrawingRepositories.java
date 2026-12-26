package com.mechuri.runary.drawing;

import java.time.Instant;
import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.Set;

import org.springframework.data.domain.Limit;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface BoardRepository extends JpaRepository<Board, String> {
    /** 내가 참여한 그 주의 함께 그리기를 한 번에 가져온다(보관함 카드, N+1을 피한다). */
    @Query("select b from Board b where b.weekStart = :week"
            + " and b.id in (select m.boardId from BoardMember m where m.accountId = :me)")
    List<Board> findJoined(@Param("me") Long me, @Param("week") LocalDate week);

    /** 진행 중이거나 아직 시작 전인 것. 끝나는 날이 가까운 순서(FRD §1). */
    @Query("select b from Board b where b.endDate >= :today and b.id in"
            + " (select m.boardId from BoardMember m where m.accountId = :me and m.removedAt is null)"
            + " order by b.endDate, b.createdAt desc")
    List<Board> findOngoing(@Param("me") Long me, @Param("today") LocalDate today);

    /** 끝났고 한 명이라도 올린 것. 시작하는 날이 늦은 순서로 이어서 받는다(FRD §1). */
    @Query("select b from Board b where b.endDate < :today and b.id in"
            + " (select m.boardId from BoardMember m where m.accountId = :me and m.removedAt is null)"
            + " and exists (select c.id from BoardCell c where c.boardId = b.id)"
            + " and (b.startDate < :beforeDate or (b.startDate = :beforeDate and b.id < :beforeId))"
            + " order by b.startDate desc, b.id desc")
    List<Board> findEnded(@Param("me") Long me, @Param("today") LocalDate today,
                          @Param("beforeDate") LocalDate beforeDate, @Param("beforeId") String beforeId, Limit limit);

    Optional<Board> findByPreviousBoardId(String previousBoardId);

    /** 이것에서 한 번 더 시작한 것 가운데 내가 들어 있는 것. 늦게 만든 것이 앞이다(FRD §8). */
    @Query("select b from Board b where (b.previousBoardId = :id or b.againOf = :id)"
            + " and b.id in (select m.boardId from BoardMember m where m.accountId = :me) order by b.createdAt desc")
    List<Board> findStartedFrom(@Param("id") String id, @Param("me") Long me, Limit limit);

    List<Board> findByEndDateAndDonePushedAtIsNull(LocalDate endDate);
    List<Board> findByEndDateAndClosingPushedAtIsNull(LocalDate endDate);

    /** 두 번 불려도 한쪽만 1을 받는다. */
    @Modifying
    @Query("update Board b set b.donePushedAt = :now where b.id = :id and b.donePushedAt is null")
    int markDone(@Param("id") String id, @Param("now") Instant now);

    @Modifying
    @Query("update Board b set b.closingPushedAt = :now where b.id = :id and b.closingPushedAt is null")
    int markClosing(@Param("id") String id, @Param("now") Instant now);

    @Query("select b from Board b where b.startDate is null or b.endDate is null")
    List<Board> findWithoutPeriod();

    /** 모두 나갔거나, 목록에서 지웠거나, 탈퇴해서 갖고 있는 사람이 없는 것(FRD §8). */
    @Query("select b from Board b where not exists"
            + " (select m.id from BoardMember m where m.boardId = b.id and m.removedAt is null)")
    List<Board> findAbandoned();
}

/** 함께 그리기 하나마다의 개수(참여 인원, 새 응원). 여러 개를 한 번에 셀 때 쓴다. */
interface BoardCount {
    String getBoardId();
    long getCount();
}

interface BoardMemberRepository extends JpaRepository<BoardMember, Long> {
    boolean existsByBoardIdAndAccountId(String boardId, Long accountId);
    long countByBoardId(String boardId);

    @Query("select m.boardId as boardId, count(m) as count from BoardMember m"
            + " where m.boardId in :boardIds group by m.boardId")
    List<BoardCount> countByBoardIds(@Param("boardIds") Collection<String> boardIds);
    List<BoardMember> findByAccountId(Long accountId);
    List<BoardMember> findByBoardId(String boardId);
    Optional<BoardMember> findByBoardIdAndAccountId(String boardId, Long accountId);
    @Modifying
    @Query("update BoardMember m set m.alertedAt = :now where m.id in :ids")
    void markAlerted(@Param("ids") Collection<Long> ids, @Param("now") Instant now);

    List<BoardMember> findByAccountIdAndBoardIdIn(Long accountId, Collection<String> boardIds);
    void deleteByBoardId(String boardId);
    void deleteByAccountId(Long accountId);
}

/** 올린 사람과 칸에 쓴 이름. */
interface CellName {
    Long getAccountId();
    String getName();
}

/** 보관함의 작은 그림에 쓰는 칸. 경로 원본은 읽지 않는다. */
interface CellThumb {
    String getBoardId();
    int getSlot();
    Long getAccountId();
    String getBackground();
    Double getCropX();
    Double getCropY();
    String getPhotoFile();
    String getRouteStyle();
    String getThumb();
}

interface BoardCellRepository extends JpaRepository<BoardCell, Long> {
    @Query("select c.accountId as accountId, c.displayName as name from BoardCell c where c.boardId = :boardId")
    List<CellName> findNames(@Param("boardId") String boardId);

    @Query("select c.boardId as boardId, c.slot as slot, c.accountId as accountId, c.background as background, c.cropX as cropX,"
            + " c.cropY as cropY, c.photoFile as photoFile, c.routeStyle as routeStyle, c.thumb as thumb"
            + " from BoardCell c where c.boardId in :boardIds order by c.slot")
    List<CellThumb> findThumbs(@Param("boardIds") Collection<String> boardIds);

    List<BoardCell> findByBoardIdOrderBySlot(String boardId);
    List<BoardCell> findByBoardIdInOrderBySlot(Collection<String> boardIds);
    Optional<BoardCell> findByBoardIdAndSlot(String boardId, int slot);
    Optional<BoardCell> findByBoardIdAndAccountId(String boardId, Long accountId);
    List<BoardCell> findByAccountId(Long accountId);

    @Query("select c.photoFile from BoardCell c where c.photoFile is not null")
    Set<String> findPhotoFiles();

    /** 실제 좌표가 남아 있거나 작은 그림이 비어 있는 것. */
    @Query("select c from BoardCell c where c.shapeOnly is null or c.shapeOnly = false or c.thumb is null")
    List<BoardCell> findUnprepared(Limit limit);
    long countByBoardId(String boardId);
    void deleteByBoardId(String boardId);
}

interface CheerRepository extends JpaRepository<Cheer, Long> {
    List<Cheer> findByCellIdInOrderBySentAtDescIdDesc(Collection<Long> cellIds);
    Optional<Cheer> findByCellIdAndAccountId(Long cellId, Long accountId);

    /** 내 러닝이 받은 응원 가운데 아직 안 본 것. 숨긴 사람이 보낸 것은 세지 않는다(FRD §15). */
    @Query("select b.boardId as boardId, count(c) as count from Cheer c join BoardCell b on b.id = c.cellId"
            + " where b.accountId = :me and b.boardId in :boardIds and c.seenAt is null and c.accountId not in"
            + " (select h.hiddenAccountId from AccountHide h where h.accountId = :me) group by b.boardId")
    List<BoardCount> countNew(@Param("me") Long me, @Param("boardIds") Collection<String> boardIds);

    @Modifying
    @Query("update Cheer c set c.seenAt = :now where c.cellId = :cellId and c.seenAt is null")
    void markSeen(@Param("cellId") Long cellId, @Param("now") Instant now);

    @Modifying
    @Query("delete from Cheer c where c.cellId = :cellId and c.accountId = :accountId")
    void take(@Param("cellId") Long cellId, @Param("accountId") Long accountId);

    @Modifying
    @Query("delete from Cheer c where c.cellId = :cellId")
    void deleteByCellId(@Param("cellId") Long cellId);

    @Modifying
    @Query("delete from Cheer c where c.accountId = :accountId")
    void deleteSentBy(@Param("accountId") Long accountId);

    /** 나갈 때 그 안에서 내가 보낸 것만 지운다. */
    @Modifying
    @Query("delete from Cheer c where c.accountId = :accountId and c.cellId in (select b.id from BoardCell b where b.boardId = :boardId)")
    void deleteSentIn(@Param("boardId") String boardId, @Param("accountId") Long accountId);

    @Modifying
    @Query("delete from Cheer c where c.cellId in (select b.id from BoardCell b where b.boardId = :boardId)")
    void deleteByBoardId(@Param("boardId") String boardId);
}

interface BoardNewsRepository extends JpaRepository<BoardNews, Long> {
    boolean existsByBoardIdAndAccountIdAndKind(String boardId, Long accountId, BoardNews.Kind kind);
    List<BoardNews> findByAnnouncedAtIsNullOrderById();
    List<BoardNews> findByBoardIdAndKindAndAnnouncedAtIsNotNull(String boardId, BoardNews.Kind kind);

    /** 아침에 두 번 불려도 한쪽만 1을 받는다. */
    @Modifying(clearAutomatically = true)
    @Query("update BoardNews n set n.announcedAt = :now where n.id = :id and n.announcedAt is null")
    int announce(@Param("id") Long id, @Param("now") Instant now);

    @Modifying
    @Query("delete from BoardNews n where n.boardId = :boardId")
    void deleteByBoardId(@Param("boardId") String boardId);

    @Modifying
    @Query("delete from BoardNews n where n.boardId = :boardId and n.accountId = :accountId")
    void deleteBy(@Param("boardId") String boardId, @Param("accountId") Long accountId);

    @Modifying
    @Query("delete from BoardNews n where n.accountId = :accountId")
    void deleteByAccountId(@Param("accountId") Long accountId);
}

interface CellReportRepository extends JpaRepository<CellReport, Long> {
    List<CellReport> findByReporterId(Long reporterId);
}

interface AccountHideRepository extends JpaRepository<AccountHide, Long> {
    List<AccountHide> findByAccountId(Long accountId);
    List<AccountHide> findByAccountIdIn(Collection<Long> accountIds);
    List<AccountHide> findByHiddenAccountId(Long hiddenAccountId);
    boolean existsByAccountIdAndHiddenAccountId(Long accountId, Long hiddenAccountId);
    void deleteByAccountId(Long accountId);
    void deleteByHiddenAccountId(Long hiddenAccountId);
}
