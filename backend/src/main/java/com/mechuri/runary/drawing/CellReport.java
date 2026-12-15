package com.mechuri.runary.drawing;

import java.time.Instant;

import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.Id;

/** 신고(FRD §10). 첫 버전은 쌓아 두기만 한다. 처리 담당은 팀이 정한다. */
@Entity
class CellReport {

    @Id
    @GeneratedValue
    private Long id;
    private String boardId;
    private int slot;
    private Long reportedAccountId;
    private Long reporterId;
    private String reason;
    private Instant createdAt = Instant.now();

    protected CellReport() {
    }

    CellReport(String boardId, int slot, Long reportedAccountId, Long reporterId, String reason) {
        this.boardId = boardId;
        this.slot = slot;
        this.reportedAccountId = reportedAccountId;
        this.reporterId = reporterId;
        this.reason = reason;
    }

    String getReason() { return reason; }
    Long getReporterId() { return reporterId; }
    Long getReportedAccountId() { return reportedAccountId; }
}
