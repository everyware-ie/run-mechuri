package com.mechuri.runary.drawing;

import java.time.LocalDate;

import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** 다른 패키지가 쓰는 입구와 정리 작업. 탈퇴(FRD §7)와 마감 30일 뒤 삭제(FRD §8). */
@Component
@EnableScheduling
public class DrawingCleanup {

    private final DrawingService service;

    DrawingCleanup(DrawingService service) {
        this.service = service;
    }

    /** 탈퇴하는 계정의 칸, 참여 기록, 숨기기를 지운다. */
    public void removeAccount(Long accountId) {
        service.removeAccount(accountId);
    }

    @Scheduled(cron = "0 30 4 * * *", zone = "Asia/Seoul")
    void purgeExpired() {
        service.purgeExpired(LocalDate.now(Board.KST));
    }
}
