package com.sorark.pms.yearend;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface YearEndResultRepository extends JpaRepository<YearEndResult, UUID> {

    List<YearEndResult> findByRunId(UUID runId);

    List<YearEndResult> findByPayslipIdIn(Collection<UUID> payslipIds);

    /** 申告の計算結果（12 月の給与が複数あるときは最後に計算したもの） */
    Optional<YearEndResult> findFirstByDeclarationIdOrderByCreatedAtDesc(UUID declarationId);

    List<YearEndResult> findByDeclarationIdIn(Collection<UUID> declarationIds);
}
