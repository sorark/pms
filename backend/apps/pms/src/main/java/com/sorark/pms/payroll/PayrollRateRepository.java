package com.sorark.pms.payroll;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PayrollRateRepository extends JpaRepository<PayrollRate, UUID> {

    List<PayrollRate> findAllByOrderByStartMonthDesc();

    /** 勤務月に適用される料率 */
    Optional<PayrollRate> findFirstByStartMonthLessThanEqualOrderByStartMonthDesc(LocalDate month);

    boolean existsByStartMonth(LocalDate startMonth);

    boolean existsByStartMonthAndIdNot(LocalDate startMonth, UUID id);
}
