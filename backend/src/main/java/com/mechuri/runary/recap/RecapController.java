package com.mechuri.runary.recap;

import java.util.List;
import java.util.Set;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import tools.jackson.databind.ObjectMapper;

/** 리캡 FRD §8 서버에 저장하는 것: 리캡에 쓴 건강 기록, 리캡을 만든 때, 공유 창을 연 때와 카드. */
@RestController
class RecapController {

    // 앱 lib/recap-format.ts의 CardKey
    private static final Set<String> CARDS = Set.of("total", "month", "when", "metaphor", "route", "type", "summary");

    /** 시각은 Unix 초. 실내 기록은 points가 비어 있다. 여기 없는 필드는 받아도 버린다. */
    record RunUpload(double startedAt, Double distanceMeters, double durationSeconds, boolean isIndoor, List<Point> points) {
        record Point(double latitude, double longitude, double time) {}
    }

    record EventUpload(RecapEvent.Kind kind, String card) {}

    private final RecapRunRepository runs;
    private final RecapEventRepository events;
    private final ObjectMapper json;

    RecapController(RecapRunRepository runs, RecapEventRepository events, ObjectMapper json) {
        this.runs = runs;
        this.events = events;
        this.json = json;
    }

    /** 같은 기록을 여러 번 올려도 한 건만 남는다. 앱은 실패하면 다음에 리캡을 열 때 다시 보낸다. */
    @PutMapping("/me/recap/runs/{healthId}")
    ResponseEntity<Void> upload(@AuthenticationPrincipal Jwt jwt, @PathVariable String healthId, @RequestBody RunUpload upload) {
        if (healthId.isBlank() || healthId.length() > 100 || upload.points() == null) {
            return ResponseEntity.badRequest().build();
        }
        Long accountId = Long.valueOf(jwt.getSubject());
        RecapRun run = runs.findByAccountIdAndHealthId(accountId, healthId).orElseGet(() -> new RecapRun(accountId, healthId));
        run.update(json.writeValueAsString(upload));
        try {
            runs.saveAndFlush(run);
        } catch (DataIntegrityViolationException e) {
            // 같은 기록을 동시에 두 번 올렸다. 먼저 들어간 것이 남아 있으니 성공으로 본다
        }
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/me/recap/events")
    ResponseEntity<Void> event(@AuthenticationPrincipal Jwt jwt, @RequestBody EventUpload upload) {
        boolean valid = upload.kind() == RecapEvent.Kind.CREATED
                ? upload.card() == null
                : upload.kind() == RecapEvent.Kind.SHARE_OPENED && upload.card() != null && CARDS.contains(upload.card());
        if (!valid) return ResponseEntity.badRequest().build();
        events.save(new RecapEvent(Long.valueOf(jwt.getSubject()), upload.kind(), upload.card()));
        return ResponseEntity.noContent().build();
    }
}
