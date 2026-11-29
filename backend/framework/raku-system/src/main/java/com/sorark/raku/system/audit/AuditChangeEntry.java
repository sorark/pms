package com.sorark.raku.system.audit;

import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;
import org.hibernate.annotations.Immutable;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/** 字段级变更（只读映射，写入见 {@link EntityChangeListener}）。 */
@Entity
@Immutable
@Table(schema = "sys", name = "audit_change")
public class AuditChangeEntry {

    @Id
    private UUID id;

    private UUID logId;
    private String entityType;
    private String entityId;
    private String operation;

    @JdbcTypeCode(SqlTypes.JSON)
    private String changes;

    private UUID userId;
    private String username;
    private Instant createdAt;

    protected AuditChangeEntry() {}

    public UUID getId() {
        return id;
    }

    public UUID getLogId() {
        return logId;
    }

    public String getEntityType() {
        return entityType;
    }

    public String getEntityId() {
        return entityId;
    }

    public String getOperation() {
        return operation;
    }

    public String getChanges() {
        return changes;
    }

    public UUID getUserId() {
        return userId;
    }

    public String getUsername() {
        return username;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }
}
