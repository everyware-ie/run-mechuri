package com.mechuri.runary.drawing;

import java.time.Instant;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

/** 채워진 칸 하나(FRD §5). 한 판에서 칸 번호와 사람이 각각 한 번만 나온다. */
@Entity
@Table(uniqueConstraints = {
        @UniqueConstraint(columnNames = {"boardId", "slot"}),
        @UniqueConstraint(columnNames = {"boardId", "accountId"})})
class BoardCell {

    @Id
    @GeneratedValue
    private Long id;

    @Column(nullable = false, length = 36)
    private String boardId;

    // 0~9. 사람이 고른 칸 번호. 위에서부터 놓인다
    @Column(nullable = false)
    private int slot;

    @Column(nullable = false)
    private Long accountId;

    @Column(nullable = false, length = 10)
    private String displayName;

    // 기본 배경 ID(예: "default-3") 또는 "photo"
    @Column(nullable = false, length = 40)
    private String background;

    // 갤러리 사진에서 보일 부분의 중심. 0~1 비율(FRD §6)
    private Double cropX;
    private Double cropY;

    // 올린 사진 파일 이름. 사진 배경인데 아직 올리지 않았으면 null
    private String photoFile;

    // 칸 가운데에 보일 한 줄 글(FRD §5). 비어 있을 수 있다
    @Column(length = 80)
    private String caption;
    // 경로 크기. 칸 높이에 대한 비율(FRD §5). 옛 행은 비어 있을 수 있어 읽을 때 기본값으로 채운다
    private Double routeScale;
    // 시간과 페이스 표시(FRD §5). 옛 행은 비어 있을 수 있어 읽을 때 기본값으로 채운다
    private Boolean showTime;
    private Boolean showPace;
    // 경로 프리셋 id(FRD §5). 옛 선 모양(plain, neon, dash)도 그대로 두고 앱이 읽을 때 맞춘다
    @Column(length = 20)
    private String routeStyle;

    // 기록과 경로(JSON). V8 전에는 oid라 하나를 읽을 때마다 DB를 열두 번쯤 오갔다
    @Column(name = "record_json", nullable = false, columnDefinition = "text")
    private String record;
    // 보관함 목록의 작은 그림에 쓰는 점(JSON). 목록은 record를 읽지 않는다. 이전 서버가 넣은 행은 비어 있다
    @Column(columnDefinition = "text")
    private String thumb;

    // 경로에서 위치를 뺐는지(FRD §5 올리는 경로). 이전 서버가 넣은 행은 비어 있다
    private Boolean shapeOnly;

    @Column(nullable = false)
    private Instant updatedAt;

    protected BoardCell() {
    }

    BoardCell(String boardId, int slot, Long accountId) {
        this.boardId = boardId;
        this.slot = slot;
        this.accountId = accountId;
    }

    void fill(String displayName, String background, Double cropX, Double cropY, String record, String thumb,
              String caption, double routeScale, boolean showTime, boolean showPace, String routeStyle) {
        this.caption = caption;
        this.routeStyle = routeStyle;
        this.routeScale = routeScale;
        this.showTime = showTime;
        this.showPace = showPace;
        this.displayName = displayName;
        this.background = background;
        this.cropX = cropX;
        this.cropY = cropY;
        setShape(record, thumb);
        this.updatedAt = Instant.now();
    }

    Long getId() { return id; }
    String getBoardId() { return boardId; }
    int getSlot() { return slot; }
    Long getAccountId() { return accountId; }
    String getDisplayName() { return displayName; }
    String getBackground() { return background; }
    Double getCropX() { return cropX; }
    Double getCropY() { return cropY; }
    String getPhotoFile() { return photoFile; }
    void setPhotoFile(String photoFile) { this.photoFile = photoFile; }
    String getRecord() { return record; }
    /** 위치를 뺀 기록과 그 작은 그림. */
    void setShape(String record, String thumb) {
        this.record = record;
        this.thumb = thumb;
        this.shapeOnly = true;
    }
    boolean isShapeOnly() { return shapeOnly != null && shapeOnly; }
    String getCaption() { return caption; }
    double getRouteScale() { return routeScale == null ? DrawingService.DEFAULT_ROUTE_SCALE : routeScale; }
    boolean isShowTime() { return showTime == null || showTime; }
    boolean isShowPace() { return showPace != null && showPace; }
    String getRouteStyle() { return routeStyle == null ? DrawingService.DEFAULT_ROUTE_STYLE : routeStyle; }
}
