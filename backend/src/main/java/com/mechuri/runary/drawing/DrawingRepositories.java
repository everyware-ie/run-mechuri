package com.mechuri.runary.drawing;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

import org.springframework.data.domain.Limit;
import org.springframework.data.jpa.repository.JpaRepository;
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

    @Query("select b from Board b where b.startDate is null or b.endDate is null")
    List<Board> findWithoutPeriod();

    /** 모두 나갔거나, 목록에서 지웠거나, 탈퇴해서 갖고 있는 사람이 없는 것(FRD §8). */
    @Query("select b from Board b where not exists"
            + " (select m.id from BoardMember m where m.boardId = b.id and m.removedAt is null)")
    List<Board> findAbandoned();
}

/** 함께 그리기 하나의 참여 인원. 여러 개를 한 번에 셀 때 쓴다. */
interface MemberCount {
    String getBoardId();
    long getCount();
}

interface BoardMemberRepository extends JpaRepository<BoardMember, Long> {
    boolean existsByBoardIdAndAccountId(String boardId, Long accountId);
    long countByBoardId(String boardId);

    @Query("select m.boardId as boardId, count(m) as count from BoardMember m"
            + " where m.boardId in :boardIds group by m.boardId")
    List<MemberCount> countByBoardIds(@Param("boardIds") Collection<String> boardIds);
    List<BoardMember> findByAccountId(Long accountId);
    List<BoardMember> findByBoardId(String boardId);
    Optional<BoardMember> findByBoardIdAndAccountId(String boardId, Long accountId);
    List<BoardMember> findByAccountIdAndBoardIdIn(Long accountId, Collection<String> boardIds);
    void deleteByBoardId(String boardId);
    void deleteByAccountId(Long accountId);
}

interface BoardCellRepository extends JpaRepository<BoardCell, Long> {
    List<BoardCell> findByBoardIdOrderBySlot(String boardId);
    List<BoardCell> findByBoardIdInOrderBySlot(Collection<String> boardIds);
    Optional<BoardCell> findByBoardIdAndSlot(String boardId, int slot);
    Optional<BoardCell> findByBoardIdAndAccountId(String boardId, Long accountId);
    List<BoardCell> findByAccountId(Long accountId);

    @Query("select c from BoardCell c where c.shapeOnly is null or c.shapeOnly = false")
    List<BoardCell> findWithRealRoute(Limit limit);
    long countByBoardId(String boardId);
    void deleteByBoardId(String boardId);
}

interface CellReportRepository extends JpaRepository<CellReport, Long> {
    List<CellReport> findByReporterId(Long reporterId);
}

interface AccountHideRepository extends JpaRepository<AccountHide, Long> {
    List<AccountHide> findByAccountId(Long accountId);
    List<AccountHide> findByHiddenAccountId(Long hiddenAccountId);
    boolean existsByAccountIdAndHiddenAccountId(Long accountId, Long hiddenAccountId);
    void deleteByAccountId(Long accountId);
    void deleteByHiddenAccountId(Long hiddenAccountId);
}
