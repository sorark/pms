package com.sorark.pms.yearend;

import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface YearEndRepository extends JpaRepository<YearEndDeclaration, UUID> {

    Optional<YearEndDeclaration> findByEmployeeIdAndYear(UUID employeeId, int year);
}
