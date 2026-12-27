package com.mechuri.runary.recap;

import java.time.Instant;

import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

/** 리캡에 쓴 건강 앱 달리기 한 건(리캡 FRD §8). 계정 + 건강 기록 ID가 같으면 한 건만 남는다. */
@Entity
@Table(uniqueConstraints = @UniqueConstraint(name = "uq_recap_run_account_id_health_id", columnNames = {"accountId", "healthId"}))
class RecapRun {

    @Id
    @GeneratedValue
    private Long id;

    @Column(nullable = false)
    private Long accountId;

    @Column(nullable = false, length = 100)
    private String healthId;

    // RecapController.RunUpload JSON. 서버는 보관만 한다
    @JdbcTypeCode(SqlTypes.LONG32VARCHAR)
    @Column(nullable = false)
    private String payload;

    @Column(nullable = false)
    private Instant uploadedAt;

    protected RecapRun() {
    }

    RecapRun(Long accountId, String healthId) {
        this.accountId = accountId;
        this.healthId = healthId;
    }

    void update(String payload) {
        this.payload = payload;
        this.uploadedAt = Instant.now();
    }

    String getPayload() { return payload; }
}
