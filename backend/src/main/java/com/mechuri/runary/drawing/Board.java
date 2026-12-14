package com.mechuri.runary.drawing;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;

/** 합동 그리기 FRD §2 판. 일요일부터 토요일까지 한 주, 칸 배치는 만들 때 정해지고 바뀌지 않는다. */
@Entity
class Board {

    static final ZoneId KST = ZoneId.of("Asia/Seoul");
    // 2026-12-14 결정: 한 판은 2명부터 10명까지. 칸은 참여한 사람만큼 늘어난다
    static final int MIN_CELLS = 2;
    static final int MAX_CELLS = 10;

    // 2×2는 2026-12 회의에서 뺐다. 배치가 다시 늘 때를 위해 필드는 남긴다
    enum Layout { ROWS_4 }

    // 초대 링크에 들어가는 값이라 추측하기 어려운 UUID 문자열을 쓴다
    @Id
    @Column(length = 36)
    private String id;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Layout layout;

    // 이 주의 일요일(한국 시간)
    @Column(nullable = false)
    private LocalDate weekStart;

    @Column(nullable = false)
    private Long createdBy;

    @Column(nullable = false)
    private Instant createdAt;

    protected Board() {
    }

    Board(String id, Layout layout, LocalDate weekStart, Long createdBy) {
        this.id = id;
        this.layout = layout;
        this.weekStart = weekStart;
        this.createdBy = createdBy;
        this.createdAt = Instant.now();
    }

    /** 오늘이 속한 주의 일요일. */
    static LocalDate sundayOf(LocalDate day) {
        return day.minusDays(day.getDayOfWeek().getValue() % 7);
    }

    /** 토요일 24:00, 곧 다음 일요일 0시(한국 시간). FRD §8 */
    Instant closesAt() {
        return weekStart.plusDays(7).atStartOfDay(KST).toInstant();
    }

    boolean isClosed(Instant now) {
        return !now.isBefore(closesAt());
    }

    String getId() { return id; }
    Layout getLayout() { return layout; }
    LocalDate getWeekStart() { return weekStart; }
    Long getCreatedBy() { return createdBy; }
    void setWeekStart(LocalDate weekStart) { this.weekStart = weekStart; }
}
