package com.mechuri.runary.drawing;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;

/** 합동 그리기 FRD §2 한 장. 고른 기간 동안 함께 채운다. 기간과 칸 배치는 만들 때 정해지고 바뀌지 않는다. */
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

    // 시작하는 날이 속한 주의 일요일(한국 시간). 이미 나간 앱이 쓴다. 새 코드는 startDate를 쓴다
    @Column(nullable = false)
    private LocalDate weekStart;

    @Column(nullable = false)
    private Long createdBy;

    @Column(nullable = false)
    private Instant createdAt;

    // 고른 기간(한국 날짜, 양 끝을 포함한다). FRD §2 기간
    private LocalDate startDate;
    private LocalDate endDate;

    // 만든 사람이 정한 처음 이름. 정하지 않았으면 null이고 앱이 기간으로 만들어 보여 준다
    @Column(length = 80)
    private String name;

    // "한 번 더"로 시작했으면 앞의 것(FRD §8). 하나에서 하나만 이어진다
    @Column(length = 36, unique = true)
    private String previousBoardId;

    // "한 번 더"로 시작했으면 앞의 것. 친구가 먼저 시작해서 previousBoardId를 못 쓴 것에도 있다
    @Column(length = 36)
    private String againOf;

    // 끝나기 전날 알림과 완성 알림을 보낸 때(FRD §16). 한 번만 보낸다
    private Instant closingPushedAt;
    private Instant donePushedAt;

    protected Board() {
    }

    Board(String id, Layout layout, String name, LocalDate startDate, LocalDate endDate, String previousBoardId, String againOf, Long createdBy) {
        this.id = id;
        this.layout = layout;
        this.name = name;
        setPeriod(startDate, endDate);
        this.previousBoardId = previousBoardId;
        this.againOf = againOf;
        this.createdBy = createdBy;
        this.createdAt = Instant.now();
    }

    /** 오늘이 속한 주의 일요일. */
    static LocalDate sundayOf(LocalDate day) {
        return day.minusDays(day.getDayOfWeek().getValue() % 7);
    }

    /** 끝나는 날의 24:00(한국 시간). FRD §8 */
    Instant closesAt() {
        return getEndDate().plusDays(1).atStartOfDay(KST).toInstant();
    }

    boolean isClosed(Instant now) {
        return !now.isBefore(closesAt());
    }

    String getId() { return id; }
    Layout getLayout() { return layout; }
    LocalDate getWeekStart() { return weekStart; }
    Long getCreatedBy() { return createdBy; }
    // 이전 서버가 넣은 행은 비어 있을 수 있다. 그때는 한 주로 본다
    LocalDate getStartDate() { return startDate == null ? weekStart : startDate; }
    LocalDate getEndDate() { return endDate == null ? weekStart.plusDays(6) : endDate; }
    String getName() { return name; }
    String getPreviousBoardId() { return previousBoardId; }

    void setPeriod(LocalDate startDate, LocalDate endDate) {
        this.startDate = startDate;
        this.endDate = endDate;
        this.weekStart = sundayOf(startDate);
    }
}
