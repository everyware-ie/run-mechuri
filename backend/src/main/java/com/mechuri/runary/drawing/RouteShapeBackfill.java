package com.mechuri.runary.drawing;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

/**
 * 전에 올린 실제 좌표를 모양으로 바꾸고, 비어 있는 작은 그림과 기간을 채운다(FRD §5 올리는 경로, §2 기간).
 *
 * <p>서버가 켜질 때마다 돌지만 바꿀 것이 없으면 조회 두 번으로 끝난다. 배포 중에 이전 서버가 넣은 행도 다음에 켜질 때 바뀐다.
 * 실패해도 응답에는 모양만 나가므로(DrawingService.view) 서버는 계속 켠다.
 */
@Component
class RouteShapeBackfill implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(RouteShapeBackfill.class);

    private final DrawingService service;

    RouteShapeBackfill(DrawingService service) {
        this.service = service;
    }

    @Override
    public void run(ApplicationArguments args) {
        try {
            int changed = convertAll();
            if (changed > 0) {
                log.info("[drawing] 칸 {}개의 경로를 정리했습니다", changed);
            }
        } catch (RuntimeException e) {
            log.warn("[drawing] 전에 올린 경로를 바꾸지 못했습니다. 다음에 켜질 때 다시 합니다", e);
        }
    }

    int convertAll() {
        service.fillMissingPeriods();
        return service.prepareCells();
    }
}
