package com.mechuri.runary.drawing;

import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

/** 판에 참여한 사람(FRD §3). 참여해야 판을 볼 수 있다. */
@Entity
@Table(uniqueConstraints = @UniqueConstraint(columnNames = {"boardId", "accountId"}))
class BoardMember {

    @Id
    @GeneratedValue
    private Long id;
    private String boardId;
    private Long accountId;

    protected BoardMember() {
    }

    BoardMember(String boardId, Long accountId) {
        this.boardId = boardId;
        this.accountId = accountId;
    }

    String getBoardId() { return boardId; }
    Long getAccountId() { return accountId; }
}
