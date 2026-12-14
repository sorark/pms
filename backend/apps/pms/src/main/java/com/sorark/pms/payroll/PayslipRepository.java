package com.sorark.pms.payroll;

import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PayslipRepository extends JpaRepository<Payslip, UUID> {

    List<Payslip> findByRunId(UUID runId);

    List<Payslip> findByEmployeeId(UUID employeeId);

    List<Payslip> findByRunIdIn(Collection<UUID> runIds);
}
