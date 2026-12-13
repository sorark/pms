package com.sorark.pms.leave;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface LeaveGrantRepository extends JpaRepository<LeaveGrant, UUID> {

    List<LeaveGrant> findByEmployeeIdOrderByGrantDateAsc(UUID employeeId);

    List<LeaveGrant> findByEmployeeIdInOrderByGrantDateAsc(Collection<UUID> employeeIds);

    boolean existsByEmployeeIdAndGrantDateAndKind(UUID employeeId, LocalDate grantDate, LeaveGrant.Kind kind);
}
