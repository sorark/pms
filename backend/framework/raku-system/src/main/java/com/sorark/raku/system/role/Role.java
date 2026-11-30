package com.sorark.raku.system.role;

import com.sorark.raku.system.audit.Audited;
import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.Instant;
import java.util.Collection;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;
import org.hibernate.annotations.SoftDelete;
import org.hibernate.annotations.SoftDeleteType;

/** 角色：一组权限码。内置角色（超级管理员 admin，权限为 *）不可删除、不可修改权限。 */
@Entity
@SoftDelete(strategy = SoftDeleteType.TIMESTAMP, columnName = "deleted_at") // 逻辑删除，见 V4 迁移
@Audited("role")
@Table(schema = "sys", name = "role")
public class Role {

    public static final String ADMIN_CODE = "admin";

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    /** 乐观锁版本号，见 OptimisticLock */
    @Version
    private long version;

    @Column(nullable = false, length = 50, updatable = false)
    private String code;

    @Column(nullable = false, length = 50)
    private String name;

    @Column(length = 200)
    private String description;

    @Column(nullable = false, updatable = false)
    private boolean builtIn;

    @ElementCollection(fetch = FetchType.EAGER)
    @CollectionTable(schema = "sys", name = "role_permission", joinColumns = @JoinColumn(name = "role_id"))
    @Column(name = "permission", nullable = false, length = 100)
    private Set<String> permissions = new HashSet<>();

    @Column(nullable = false, updatable = false)
    private Instant createdAt;

    protected Role() {}

    public Role(String code, String name, String description, Collection<String> permissions) {
        this(code, name, description, permissions, false);
    }

    private Role(String code, String name, String description, Collection<String> permissions, boolean builtIn) {
        this.code = code;
        this.name = name;
        this.description = description;
        this.permissions = new HashSet<>(permissions);
        this.builtIn = builtIn;
    }

    /** 超级管理员角色：拥有全部权限 */
    public static Role superAdmin(String name) {
        return new Role(ADMIN_CODE, name, null, Set.of("*"), true);
    }

    @PrePersist
    void prePersist() {
        if (createdAt == null) createdAt = Instant.now();
    }

    public void update(String name, String description, Collection<String> permissions) {
        this.name = name;
        this.description = description;
        if (!builtIn) this.permissions = new HashSet<>(permissions);
    }

    public UUID getId() {
        return id;
    }

    public String getCode() {
        return code;
    }

    public String getName() {
        return name;
    }

    public String getDescription() {
        return description;
    }

    public boolean isBuiltIn() {
        return builtIn;
    }

    public Set<String> getPermissions() {
        return Set.copyOf(permissions);
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public long getVersion() {
        return version;
    }
}
