package com.sorark.pms.payroll;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PriorPaymentRepository extends JpaRepository<PriorPayment, UUID> {

    List<PriorPayment> findByEmployeeIdAndPayDateBetweenOrderByPayDate(UUID employeeId, LocalDate from, LocalDate to);

    boolean existsByEmployeeIdAndPayDate(UUID employeeId, LocalDate payDate);

    boolean existsByEmployeeIdAndPayDateAndIdNot(UUID employeeId, LocalDate payDate, UUID id);
}
