package com.mechuri.runary.recap;

import org.springframework.stereotype.Component;

/** 탈퇴(로그인 FRD §7)할 때 다른 패키지가 쓰는 입구. 리캡에 쓴 기록과 리캡 이벤트를 지운다. */
@Component
public class RecapCleanup {

    private final RecapRunRepository runs;
    private final RecapEventRepository events;

    RecapCleanup(RecapRunRepository runs, RecapEventRepository events) {
        this.runs = runs;
        this.events = events;
    }

    public void removeAccount(Long accountId) {
        runs.deleteByAccountId(accountId);
        events.deleteByAccountId(accountId);
    }
}
