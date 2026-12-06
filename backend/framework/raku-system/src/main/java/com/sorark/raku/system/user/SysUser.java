package com.sorark.raku.system.user;

import com.sorark.raku.system.audit.AuditIgnore;
import com.sorark.raku.system.audit.AuditableEntity;
import com.sorark.raku.system.audit.Audited;
import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.Duration;
import java.time.Instant;
import java.util.Collection;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;
import org.hibernate.annotations.OptimisticLock;
import org.hibernate.annotations.SoftDelete;
import org.hibernate.annotations.SoftDeleteType;

/** 系统用户（可登录的账号）。角色、部门以 ID 引用。 */
@Entity
@SoftDelete(strategy = SoftDeleteType.TIMESTAMP, columnName = "deleted_at") // 逻辑删除，见 V4 迁移
@Audited("user")
@Table(schema = "sys", name = "app_user")
public class SysUser extends AuditableEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    /** 乐观锁版本号，见 OptimisticLock */
    @Version
    private long version;

    @Column(nullable = false, length = 50, updatable = false)
    private String username;

    /** 还没有设置密码（等待本人通过邀请链接设置）时为 null，不能登录 */
    @AuditIgnore
    @OptimisticLock(excluded = true) // 登录、改密码不影响他人编辑资料
    @Column(length = 100)
    private String passwordHash;

    @Column(nullable = false, length = 50)
    private String name;

    private String email;

    @Column(length = 30)
    private String phone;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private UserStatus status;

    @ElementCollection(fetch = FetchType.EAGER)
    @CollectionTable(schema = "sys", name = "user_role", joinColumns = @JoinColumn(name = "user_id"))
    @Column(name = "role_id", nullable = false)
    private Set<UUID> roleIds = new HashSet<>();

    @AuditIgnore
    @OptimisticLock(excluded = true) // 登录、改密码不影响他人编辑资料
    @Column(nullable = false)
    private int failedAttempts;

    @AuditIgnore
    @OptimisticLock(excluded = true) // 登录、改密码不影响他人编辑资料
    private Instant lockedUntil;

    @AuditIgnore
    @OptimisticLock(excluded = true) // 登录、改密码不影响他人编辑资料
    private Instant lastLoginAt;

    @AuditIgnore
    @OptimisticLock(excluded = true) // 登录、改密码不影响他人编辑资料
    private Instant passwordChangedAt;

    protected SysUser() {}

    /** passwordHash 为 null 时本人通过设置密码链接设置 */
    public SysUser(String username, String passwordHash, String name, UserStatus status) {
        this.username = username;
        this.passwordHash = passwordHash;
        this.name = name;
        this.status = status;
        this.passwordChangedAt = passwordHash == null ? null : Instant.now();
    }

    public SysUser update(String name, String email, String phone, Collection<UUID> roleIds, UserStatus status) {
        this.name = name;
        this.email = email;
        this.phone = phone;
        this.roleIds = new HashSet<>(roleIds);
        this.status = status;
        return this;
    }

    public void changePassword(String passwordHash) {
        this.passwordHash = passwordHash;
        this.passwordChangedAt = Instant.now();
        unlock();
    }

    /** 已设置密码（邀请链接尚未使用时为 false） */
    public boolean hasPassword() {
        return passwordHash != null;
    }

    public boolean isActive() {
        return status == UserStatus.ACTIVE;
    }

    public boolean isLocked(Instant now) {
        return lockedUntil != null && lockedUntil.isAfter(now);
    }

    /** 记录一次登录失败；达到上限时锁定 */
    public void loginFailed(int maxFailures, Duration lockDuration, Instant now) {
        failedAttempts++;
        if (failedAttempts >= maxFailures) {
            lockedUntil = now.plus(lockDuration);
            failedAttempts = 0;
        }
    }

    public void loginSucceeded(Instant now) {
        failedAttempts = 0;
        lockedUntil = null;
        lastLoginAt = now;
    }

    public void unlock() {
        failedAttempts = 0;
        lockedUntil = null;
    }

    /** 演示数据等需要指定创建时间时使用 */
    public SysUser withCreatedAt(Instant createdAt) {
        initCreatedAt(createdAt);
        return this;
    }

    public UUID getId() {
        return id;
    }

    public String getUsername() {
        return username;
    }

    public String getPasswordHash() {
        return passwordHash;
    }

    public String getName() {
        return name;
    }

    public String getEmail() {
        return email;
    }

    public String getPhone() {
        return phone;
    }

    public UserStatus getStatus() {
        return status;
    }

    public Set<UUID> getRoleIds() {
        return Set.copyOf(roleIds);
    }

    public Instant getLockedUntil() {
        return lockedUntil;
    }

    public Instant getLastLoginAt() {
        return lastLoginAt;
    }

    public Instant getPasswordChangedAt() {
        return passwordChangedAt;
    }

    public long getVersion() {
        return version;
    }
}
