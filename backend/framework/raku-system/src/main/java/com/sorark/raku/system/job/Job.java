package com.sorark.raku.system.job;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;
import org.hibernate.annotations.Immutable;

/**
 * 异步任务（只读映射，用于查询）。状态变化由 {@link JobStore} 用 SQL 直接更新：
 * 多台服务器、多个线程同时操作同一张表，不经过 JPA 的缓存。
 */
@Entity
@Immutable
@Table(schema = "sys", name = "job")
public class Job {

    @Id
    private UUID id;

    private String type;

    @Enumerated(EnumType.STRING)
    private JobStatus status;

    private String locale;
    private int progress;
    private String message;
    private UUID resultFileId;
    private String errorCode;
    private String errorMessage;
    private int attempts;
    private int maxAttempts;
    private Instant runAt;
    private boolean cancelRequested;
    private UUID createdBy;

    @Column(name = "created_at")
    private Instant createdAt;

    private Instant startedAt;
    private Instant finishedAt;

    protected Job() {}

    public UUID getId() {
        return id;
    }

    public String getType() {
        return type;
    }

    public JobStatus getStatus() {
        return status;
    }

    public String getLocale() {
        return locale;
    }

    public int getProgress() {
        return progress;
    }

    public String getMessage() {
        return message;
    }

    public UUID getResultFileId() {
        return resultFileId;
    }

    public String getErrorCode() {
        return errorCode;
    }

    public String getErrorMessage() {
        return errorMessage;
    }

    public int getAttempts() {
        return attempts;
    }

    public int getMaxAttempts() {
        return maxAttempts;
    }

    public Instant getRunAt() {
        return runAt;
    }

    public boolean isCancelRequested() {
        return cancelRequested;
    }

    public UUID getCreatedBy() {
        return createdBy;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public Instant getStartedAt() {
        return startedAt;
    }

    public Instant getFinishedAt() {
        return finishedAt;
    }
}
