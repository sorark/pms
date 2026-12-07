package com.sorark.sample.customer;

import com.sorark.raku.system.audit.AuditableEntity;
import com.sorark.raku.system.audit.Audited;
import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.OrderColumn;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Currency;
import java.util.List;
import java.util.UUID;
import org.hibernate.annotations.BatchSize;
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

    /** 信用额度（可为空），小数位由 currency 决定，见 Money */
    @Column(precision = 15, scale = 2)
    private BigDecimal creditLimit;

    @Column(nullable = false, length = 3)
    private Currency currency;

    /** 联系人（按表单中的顺序）。一览中一次取多个客户的联系人（BatchSize），避免逐条查询 */
    @ElementCollection
    @CollectionTable(name = "customer_contact", joinColumns = @JoinColumn(name = "customer_id"))
    @OrderColumn(name = "sort_order")
    @BatchSize(size = 100)
    private List<CustomerContact> contacts = new ArrayList<>();

    protected Customer() {}

    public Customer(
            String name,
            String email,
            CustomerLevel level,
            CustomerStatus status,
            BigDecimal creditLimit,
            Currency currency) {
        update(name, email, level, status, creditLimit, currency);
    }

    public void update(
            String name,
            String email,
            CustomerLevel level,
            CustomerStatus status,
            BigDecimal creditLimit,
            Currency currency) {
        this.name = name;
        this.email = email;
        this.level = level;
        this.status = status;
        this.creditLimit = creditLimit;
        this.currency = currency;
    }

    /** 联系人整体替换（内容没有变化时不改动，避免无意义的修改历史） */
    public void replaceContacts(List<CustomerContact> contacts) {
        if (this.contacts.equals(contacts)) return;
        this.contacts.clear();
        this.contacts.addAll(contacts);
    }

    /** 信用额度变更申请承认后 */
    public void changeCreditLimit(BigDecimal creditLimit, Currency currency) {
        this.creditLimit = creditLimit;
        this.currency = currency;
    }

    public Customer withCreatedAt(Instant createdAt) {
        initCreatedAt(createdAt);
        return this;
    }

    public List<CustomerContact> getContacts() {
        return List.copyOf(contacts);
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

    public BigDecimal getCreditLimit() {
        return creditLimit;
    }

    public Currency getCurrency() {
        return currency;
    }

    public long getVersion() {
        return version;
    }
}
