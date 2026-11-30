package com.sorark.raku.system.audit;

import jakarta.persistence.Column;
import jakarta.persistence.MappedSuperclass;
import jakarta.persistence.PrePersist;
import java.time.Instant;
import java.util.UUID;

/**
 * 业务实体的公共基类：创建时间 / 创建人、最后更新时间 / 更新人，由框架自动填写，业务代码不要赋值。
 *
 * <ul>
 *   <li>新建时（persist）填写四个字段，更新人 = 创建人
 *   <li>修改时（flush）由 {@link AuditFieldsListener} 更新 updatedAt / updatedBy；只有标了
 *       {@code @OptimisticLock(excluded = true)} 的字段变化（如最后登录时间）不算修改
 *   <li>操作人取当前登录用户；初始化数据、定时任务等没有登录用户时为 null
 * </ul>
 *
 * 迁移中对应的列：{@code created_at timestamptz not null, created_by uuid, updated_at timestamptz not null,
 * updated_by uuid}（操作人不加外键）。接口返回操作人姓名时用 {@code UserNames}。
 */
@MappedSuperclass
public abstract class AuditableEntity {

    @Column(nullable = false, updatable = false)
    private Instant createdAt;

    @Column(updatable = false)
    private UUID createdBy;

    @Column(nullable = false)
    private Instant updatedAt;

    private UUID updatedBy;

    @PrePersist
    void fillCreated() {
        if (createdAt == null) createdAt = Instant.now();
        if (createdBy == null) createdBy = AuditContext.currentUserId();
        if (updatedAt == null) updatedAt = createdAt;
        if (updatedBy == null) updatedBy = createdBy;
    }

    void markUpdated(Instant at, UUID by) {
        this.updatedAt = at;
        this.updatedBy = by;
    }

    /** 仅用于演示数据 / 数据导入：指定创建时间（须在保存前调用） */
    protected void initCreatedAt(Instant createdAt) {
        this.createdAt = createdAt;
        this.updatedAt = createdAt;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public UUID getCreatedBy() {
        return createdBy;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }

    public UUID getUpdatedBy() {
        return updatedBy;
    }
}
