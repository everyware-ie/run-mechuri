package com.mechuri.runary.drawing;

import java.time.Instant;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

/** 친구들에게 알릴 일(FRD §16). 한 사람이 한 장에 처음 올린 것과 한 번 더 시작한 것만 적는다. 다시 꾸민 것은 알리지 않는다. */
@Entity
@Table(uniqueConstraints = @UniqueConstraint(columnNames = {"boardId", "accountId", "kind"}))
class BoardNews {

    enum Kind { UPLOAD, AGAIN }

    @Id
    @GeneratedValue
    private Long id;
    @Column(nullable = false, length = 36)
    private String boardId;
    @Column(nullable = false)
    private Long accountId;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20, columnDefinition = "varchar(20)")
    private Kind kind;
    @Column(nullable = false)
    private Instant happenedAt;
    /** 알린 때. 밤에 생긴 것은 아침까지 비어 있다 */
    private Instant announcedAt;

    protected BoardNews() {
    }

    BoardNews(String boardId, Long accountId, Kind kind, Instant happenedAt, Instant announcedAt) {
        this.boardId = boardId;
        this.accountId = accountId;
        this.kind = kind;
        this.happenedAt = happenedAt;
        this.announcedAt = announcedAt;
    }

    Long getId() { return id; }
    String getBoardId() { return boardId; }
    Long getAccountId() { return accountId; }
    Kind getKind() { return kind; }
    Instant getHappenedAt() { return happenedAt; }
    Instant getAnnouncedAt() { return announcedAt; }
}
