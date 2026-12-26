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

/** 응원(FRD §15). 한 사람이 러닝 하나에 하나만 보내고, 다른 말을 누르면 바뀐다. */
@Entity
@Table(uniqueConstraints = @UniqueConstraint(columnNames = {"cellId", "accountId"}))
class Cheer {

    /** 화면의 말은 앱이 정한다: 잘 뛰었어요, 멋져요, 같이 뛰어요 */
    enum Kind { WELL_DONE, COOL, TOGETHER }

    @Id
    @GeneratedValue
    private Long id;
    @Column(nullable = false)
    private Long cellId;
    @Column(nullable = false)
    private Long accountId;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20, columnDefinition = "varchar(20)")
    private Kind kind;
    @Column(nullable = false)
    private Instant sentAt;
    /** 받은 사람이 내 러닝 화면에서 본 때. 보관함의 `새 응원`은 비어 있는 것만 센다 */
    private Instant seenAt;

    protected Cheer() {
    }

    Cheer(Long cellId, Long accountId, Kind kind) {
        this.cellId = cellId;
        this.accountId = accountId;
        this.kind = kind;
        this.sentAt = Instant.now();
    }

    /** 말을 바꾸면 가장 최근 것이 된다. 이미 본 응원이면 새 응원으로 다시 세지 않는다. */
    void change(Kind kind) {
        if (this.kind != kind) {
            this.kind = kind;
            this.sentAt = Instant.now();
        }
    }

    Long getCellId() { return cellId; }
    Long getAccountId() { return accountId; }
    Kind getKind() { return kind; }
    Instant getSentAt() { return sentAt; }
    Instant getSeenAt() { return seenAt; }
}
