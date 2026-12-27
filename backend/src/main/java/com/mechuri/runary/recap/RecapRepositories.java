package com.mechuri.runary.recap;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

interface RecapRunRepository extends JpaRepository<RecapRun, Long> {
    Optional<RecapRun> findByAccountIdAndHealthId(Long accountId, String healthId);
    long countByAccountId(Long accountId);

    @Modifying
    @Query("delete from RecapRun r where r.accountId = :accountId")
    void deleteByAccountId(Long accountId);
}

interface RecapEventRepository extends JpaRepository<RecapEvent, Long> {
    List<RecapEvent> findByAccountId(Long accountId);

    @Modifying
    @Query("delete from RecapEvent e where e.accountId = :accountId")
    void deleteByAccountId(Long accountId);
}
