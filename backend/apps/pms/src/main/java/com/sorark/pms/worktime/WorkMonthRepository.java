package com.sorark.pms.worktime;

import java.time.LocalDate;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface WorkMonthRepository extends JpaRepository<WorkMonth, UUID> {

    Optional<WorkMonth> findByEmployeeIdAndMonth(UUID employeeId, LocalDate month);
}
