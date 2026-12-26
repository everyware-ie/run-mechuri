package com.mechuri.runary.drawing;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface BoardRepository extends JpaRepository<Board, String> {
    /** 내가 참여한 그 주의 함께 그리기를 한 번에 가져온다(보관함 카드, N+1을 피한다). */
    @Query("select b from Board b where b.weekStart = :week"
            + " and b.id in (select m.boardId from BoardMember m where m.accountId = :me)")
    List<Board> findJoined(@Param("me") Long me, @Param("week") LocalDate week);

    @Query("select b from Board b where not exists (select m.id from BoardMember m where m.boardId = b.id)")
    List<Board> findWithoutMembers();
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
    void deleteByAccountId(Long accountId);
}

interface BoardCellRepository extends JpaRepository<BoardCell, Long> {
    List<BoardCell> findByBoardIdOrderBySlot(String boardId);
    List<BoardCell> findByBoardIdInOrderBySlot(Collection<String> boardIds);
    Optional<BoardCell> findByBoardIdAndSlot(String boardId, int slot);
    Optional<BoardCell> findByBoardIdAndAccountId(String boardId, Long accountId);
    List<BoardCell> findByAccountId(Long accountId);
    long countByBoardId(String boardId);
    void deleteByBoardId(String boardId);
}

interface CellReportRepository extends JpaRepository<CellReport, Long> {
    List<CellReport> findByReporterId(Long reporterId);
}

interface AccountHideRepository extends JpaRepository<AccountHide, Long> {
    List<AccountHide> findByAccountId(Long accountId);
    boolean existsByAccountIdAndHiddenAccountId(Long accountId, Long hiddenAccountId);
    void deleteByAccountId(Long accountId);
    void deleteByHiddenAccountId(Long hiddenAccountId);
}
