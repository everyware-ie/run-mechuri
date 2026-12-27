package com.mechuri.runary.recap;

import java.time.Instant;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.Id;

/** 리캡을 만든 때와 공유 창을 연 때(리캡 FRD §8). */
@Entity
class RecapEvent {

    enum Kind { CREATED, SHARE_OPENED }

    @Id
    @GeneratedValue
    private Long id;

    @Column(nullable = false)
    private Long accountId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private Kind kind;

    // 공유 창을 연 카드. 리캡을 만든 때는 비어 있다
    @Column(length = 20)
    private String card;

    @Column(nullable = false)
    private Instant happenedAt;

    protected RecapEvent() {
    }

    RecapEvent(Long accountId, Kind kind, String card) {
        this.accountId = accountId;
        this.kind = kind;
        this.card = card;
        this.happenedAt = Instant.now();
    }

    Kind getKind() { return kind; }
    String getCard() { return card; }
}
