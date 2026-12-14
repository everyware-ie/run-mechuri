package com.mechuri.runary.drawing;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

interface BoardRepository extends JpaRepository<Board, String> {
    List<Board> findByWeekStartLessThan(LocalDate weekStart);
}

interface BoardMemberRepository extends JpaRepository<BoardMember, Long> {
    boolean existsByBoardIdAndAccountId(String boardId, Long accountId);
    long countByBoardId(String boardId);
    List<BoardMember> findByAccountId(Long accountId);
    void deleteByBoardId(String boardId);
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
