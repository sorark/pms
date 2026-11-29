package com.sorark.raku.system.audit;

import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

interface AuditLogRepository extends JpaRepository<AuditLogEntry, UUID>, JpaSpecificationExecutor<AuditLogEntry> {}

interface AuditChangeRepository extends JpaRepository<AuditChangeEntry, UUID> {

    List<AuditChangeEntry> findByLogIdOrderByCreatedAtAsc(UUID logId);

    List<AuditChangeEntry> findByEntityTypeAndEntityIdOrderByCreatedAtDesc(String entityType, String entityId);
}
