package com.mechuri.runary.drawing;

import java.time.Instant;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.Id;
import jakarta.persistence.Lob;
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

    // 0~3. 2×2는 왼쪽 위부터 오른쪽으로, 세로 4행은 위부터, 가로 4열은 왼쪽부터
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

    @Lob
    @Column(nullable = false)
    private String record;

    @Column(nullable = false)
    private Instant updatedAt;

    protected BoardCell() {
    }

    BoardCell(String boardId, int slot, Long accountId) {
        this.boardId = boardId;
        this.slot = slot;
        this.accountId = accountId;
    }

    void fill(String displayName, String background, Double cropX, Double cropY, String record) {
        this.displayName = displayName;
        this.background = background;
        this.cropX = cropX;
        this.cropY = cropY;
        this.record = record;
        this.updatedAt = Instant.now();
    }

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
}
