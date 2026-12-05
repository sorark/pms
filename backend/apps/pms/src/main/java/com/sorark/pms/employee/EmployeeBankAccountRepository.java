package com.sorark.pms.employee;

import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface EmployeeBankAccountRepository extends JpaRepository<EmployeeBankAccount, UUID> {

    Optional<EmployeeBankAccount> findByEmployeeId(UUID employeeId);
}
