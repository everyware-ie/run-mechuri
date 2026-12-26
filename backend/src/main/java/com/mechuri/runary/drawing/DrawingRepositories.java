package com.mechuri.runary.drawing;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

interface BoardRepository extends JpaRepository<Board, String> {
    @Query("select b from Board b where not exists (select m.id from BoardMember m where m.boardId = b.id)")
    List<Board> findWithoutMembers();
}

interface BoardMemberRepository extends JpaRepository<BoardMember, Long> {
    boolean existsByBoardIdAndAccountId(String boardId, Long accountId);
    long countByBoardId(String boardId);
    List<BoardMember> findByAccountId(Long accountId);
    void deleteByAccountId(Long accountId);
}

interface BoardCellRepository extends JpaRepository<BoardCell, Long> {
    List<BoardCell> findByBoardIdOrderBySlot(String boardId);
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
