package com.sorark.sample.customer;

import com.sorark.raku.system.audit.AuditableEntity;
import com.sorark.raku.system.audit.Audited;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.Instant;
import java.util.UUID;
import org.hibernate.annotations.SoftDelete;
import org.hibernate.annotations.SoftDeleteType;

/** 示例业务实体：客户（演示 crud-module 的标准写法）。 */
@Entity
@SoftDelete(strategy = SoftDeleteType.TIMESTAMP, columnName = "deleted_at") // 逻辑删除，见 V4 迁移
@Audited("customer")
@Table(name = "customer")
public class Customer extends AuditableEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    /** 乐观锁版本号，见 OptimisticLock */
    @Version
    private long version;

    @Column(nullable = false, length = 50)
    private String name;

    @Column(nullable = false)
    private String email;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private CustomerLevel level;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private CustomerStatus status;

    protected Customer() {}

    public Customer(String name, String email, CustomerLevel level, CustomerStatus status) {
        this.name = name;
        this.email = email;
        this.level = level;
        this.status = status;
    }

    public void update(String name, String email, CustomerLevel level, CustomerStatus status) {
        this.name = name;
        this.email = email;
        this.level = level;
        this.status = status;
    }

    public Customer withCreatedAt(Instant createdAt) {
        initCreatedAt(createdAt);
        return this;
    }

    public UUID getId() {
        return id;
    }

    public String getName() {
        return name;
    }

    public String getEmail() {
        return email;
    }

    public CustomerLevel getLevel() {
        return level;
    }

    public CustomerStatus getStatus() {
        return status;
    }

    public long getVersion() {
        return version;
    }
}
