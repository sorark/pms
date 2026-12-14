package com.sorark.pms.salary;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface EmployeeSalaryRepository extends JpaRepository<EmployeeSalary, UUID> {

    List<EmployeeSalary> findByEmployeeIdOrderByStartMonthDesc(UUID employeeId);

    /** 指定の社員の、指定月以前に適用開始した設定（新しい順）。一覧で社員ごとの適用中の設定を選ぶ */
    List<EmployeeSalary> findByEmployeeIdInAndStartMonthLessThanEqualOrderByStartMonthDesc(
            Collection<UUID> employeeIds, LocalDate month);

    boolean existsByEmployeeIdAndStartMonth(UUID employeeId, LocalDate startMonth);

    boolean existsByEmployeeIdAndStartMonthAndIdNot(UUID employeeId, LocalDate startMonth, UUID id);
}
