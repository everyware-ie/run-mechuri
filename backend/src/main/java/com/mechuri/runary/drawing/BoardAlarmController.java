package com.mechuri.runary.drawing;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.ZonedDateTime;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

/**
 * 아침 8시, 아침 9시, 저녁 8시 50분에 Cloud Scheduler가 부른다. 서버는 쓰는 사람이 없으면 꺼져 있어서 스스로 때를 맞추지 못한다.
 * 무엇을 보낼지는 부른 시각을 보고 BoardAlarm이 정한다. 정한 토큰이 없으면 이 주소는 없는 것과 같다.
 */
@RestController
class BoardAlarmController {

    private final BoardAlarm alarm;
    private final byte[] token;

    BoardAlarmController(BoardAlarm alarm, @Value("${app.scheduler-token:}") String token) {
        this.alarm = alarm;
        this.token = token.getBytes(StandardCharsets.UTF_8);
    }

    @PostMapping("/internal/push")
    ResponseEntity<Void> run(@RequestHeader(name = "X-Scheduler-Token", defaultValue = "") String given) {
        if (token.length == 0 || !MessageDigest.isEqual(token, given.getBytes(StandardCharsets.UTF_8))) {
            return ResponseEntity.notFound().build();
        }
        alarm.runDue(ZonedDateTime.now(Board.KST));
        return ResponseEntity.noContent().build();
    }
}
