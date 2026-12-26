package com.mechuri.runary.push;

import java.time.Instant;
import java.util.Collection;
import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;

/** 알림을 받는 기기(합동 그리기 FRD §16). 토큰 하나는 마지막으로 로그인한 계정의 것이다. */
@Entity
class PushDevice {

    @Id
    @Column(length = 200)
    private String token;
    @Column(nullable = false)
    private Long accountId;
    @Column(nullable = false)
    private Instant updatedAt;

    protected PushDevice() {
    }

    PushDevice(String token, Long accountId) {
        this.token = token;
        this.accountId = accountId;
        this.updatedAt = Instant.now();
    }

    String getToken() { return token; }
    Long getAccountId() { return accountId; }
}

interface PushDeviceRepository extends JpaRepository<PushDevice, String> {
    List<PushDevice> findByAccountIdIn(Collection<Long> accountIds);

    @Modifying
    @Query("delete from PushDevice d where d.token = :token and d.accountId = :accountId")
    void remove(@Param("token") String token, @Param("accountId") Long accountId);

    @Modifying
    @Query("delete from PushDevice d where d.accountId = :accountId")
    void removeAll(@Param("accountId") Long accountId);

    @Modifying
    @Query("delete from PushDevice d where d.token in :tokens")
    void removeDead(@Param("tokens") Collection<String> tokens);
}
