package com.sorark.raku.system.audit;

import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;
import org.hibernate.annotations.Immutable;

/** 操作日志（只读映射，写入见 {@link AuditWriter}）。 */
@Entity
@Immutable
@Table(schema = "sys", name = "audit_log")
public class AuditLogEntry {

    @Id
    private UUID id;

    private String action;
    private String targetType;
    private String targetId;
    private UUID userId;
    private String username;
    private boolean success;
    private String errorCode;
    private String ip;
    private String userAgent;
    private int durationMs;
    private Instant createdAt;

    protected AuditLogEntry() {}

    public UUID getId() {
        return id;
    }

    public String getAction() {
        return action;
    }

    public String getTargetType() {
        return targetType;
    }

    public String getTargetId() {
        return targetId;
    }

    public UUID getUserId() {
        return userId;
    }

    public String getUsername() {
        return username;
    }

    public boolean isSuccess() {
        return success;
    }

    public String getErrorCode() {
        return errorCode;
    }

    public String getIp() {
        return ip;
    }

    public String getUserAgent() {
        return userAgent;
    }

    public int getDurationMs() {
        return durationMs;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }
}
