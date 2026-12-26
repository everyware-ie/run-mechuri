package com.mechuri.runary.drawing;

import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

/** 이 사람의 칸 숨기기(FRD §10). 숨긴 사람의 칸은 내 판 화면에서 내용 없이 내려간다. */
@Entity
@Table(uniqueConstraints = @UniqueConstraint(columnNames = {"accountId", "hiddenAccountId"}))
class AccountHide {

    @Id
    @GeneratedValue
    private Long id;
    private Long accountId;
    private Long hiddenAccountId;

    protected AccountHide() {
    }

    AccountHide(Long accountId, Long hiddenAccountId) {
        this.accountId = accountId;
        this.hiddenAccountId = hiddenAccountId;
    }

    Long getAccountId() { return accountId; }
    Long getHiddenAccountId() { return hiddenAccountId; }
}
