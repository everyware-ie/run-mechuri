package com.mechuri.runary.drawing;

import java.time.Instant;

import jakarta.persistence.Column;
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
    // 내가 바꾼 이름. 나에게만 보인다(FRD §2 이름)
    @Column(length = 80)
    private String customName;
    private Instant joinedAt;
    // 끝난 뒤 내 목록에서 지운 때. 참여는 남아서 친구들에게는 그대로 보인다(FRD §1)
    private Instant removedAt;
    // 친구가 올렸다고 마지막으로 소리 내어 알린 때(FRD §16)
    private Instant alertedAt;

    protected BoardMember() {
    }

    BoardMember(String boardId, Long accountId) {
        this.boardId = boardId;
        this.accountId = accountId;
        this.joinedAt = Instant.now();
    }

    String getBoardId() { return boardId; }
    Long getId() { return id; }
    Long getAccountId() { return accountId; }
    String getCustomName() { return customName; }
    void setCustomName(String customName) { this.customName = customName; }
    Instant getJoinedAt() { return joinedAt; }
    boolean isRemoved() { return removedAt != null; }
    Instant getAlertedAt() { return alertedAt; }
    void setRemovedAt(Instant removedAt) { this.removedAt = removedAt; }
}
