package com.sorark.pms.costrate;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface EmployeeCostRateRepository extends JpaRepository<EmployeeCostRate, UUID> {

    List<EmployeeCostRate> findByEmployeeIdOrderByStartMonthDesc(UUID employeeId);

    boolean existsByEmployeeIdAndStartMonth(UUID employeeId, LocalDate startMonth);

    boolean existsByEmployeeIdAndStartMonthAndIdNot(UUID employeeId, LocalDate startMonth, UUID id);
}
