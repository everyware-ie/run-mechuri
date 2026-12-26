package com.mechuri.runary.push;

import java.util.regex.Pattern;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import com.mechuri.runary.account.AccountRepository;

/** 앱이 알림을 허용했을 때 기기를 등록하고, 로그아웃할 때 지운다. 탈퇴하면 AccountController가 모두 지운다. */
@RestController
public class PushDevices {

    // 애플 기기 토큰은 16진수다. 길이는 바뀔 수 있다고 해서 넉넉히 받는다
    private static final Pattern TOKEN = Pattern.compile("[0-9a-fA-F]{32,200}");

    record DeviceRequest(String token) {}

    private final PushDeviceRepository devices;
    private final AccountRepository accounts;

    PushDevices(PushDeviceRepository devices, AccountRepository accounts) {
        this.devices = devices;
        this.accounts = accounts;
    }

    @PutMapping("/me/device")
    @Transactional
    ResponseEntity<Void> register(@AuthenticationPrincipal Jwt jwt, @RequestBody DeviceRequest request) {
        Long me = Long.valueOf(jwt.getSubject());
        // 탈퇴한 계정의 토큰이 아직 살아 있을 수 있다
        if (!accounts.existsById(me)) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        }
        devices.save(new PushDevice(valid(request), me));
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/me/device")
    @Transactional
    ResponseEntity<Void> remove(@AuthenticationPrincipal Jwt jwt, @RequestBody DeviceRequest request) {
        devices.remove(valid(request), Long.valueOf(jwt.getSubject()));
        return ResponseEntity.noContent().build();
    }

    @Transactional
    public void removeAccount(Long accountId) {
        devices.removeAll(accountId);
    }

    private static String valid(DeviceRequest request) {
        if (request.token() == null || !TOKEN.matcher(request.token()).matches()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }
        return request.token().toLowerCase(java.util.Locale.ROOT);
    }
}
