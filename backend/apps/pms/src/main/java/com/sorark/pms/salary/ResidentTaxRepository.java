package com.sorark.pms.salary;

import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ResidentTaxRepository extends JpaRepository<ResidentTax, UUID> {

    List<ResidentTax> findByEmployeeIdOrderByFiscalYearDesc(UUID employeeId);

    List<ResidentTax> findByEmployeeIdInAndFiscalYear(Collection<UUID> employeeIds, int fiscalYear);

    boolean existsByEmployeeIdAndFiscalYear(UUID employeeId, int fiscalYear);

    boolean existsByEmployeeIdAndFiscalYearAndIdNot(UUID employeeId, int fiscalYear, UUID id);
}
