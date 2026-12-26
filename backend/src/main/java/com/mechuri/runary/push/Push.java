package com.mechuri.runary.push;

import java.time.Instant;

/**
 * 보낼 알림 하나.
 * group이 같은 것은 iOS가 알림 센터에 한 장으로 바꿔 보여 준다. quiet면 소리와 배너 없이 바꾸기만 한다.
 * 기기가 꺼져 있으면 expiresAt까지만 애플이 갖고 있다가 보낸다.
 */
public record Push(Long accountId, String title, String body, String boardId, String group, boolean quiet, Instant expiresAt) {}
