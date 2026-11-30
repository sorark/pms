package com.sorark.raku.system.dept;

import com.sorark.raku.system.audit.AuditableEntity;
import com.sorark.raku.system.audit.Audited;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.util.UUID;
import org.hibernate.annotations.SoftDelete;
import org.hibernate.annotations.SoftDeleteType;

/** 部门（树形，parentId 为空表示顶级）。 */
@Entity
@SoftDelete(strategy = SoftDeleteType.TIMESTAMP, columnName = "deleted_at") // 逻辑删除，见 V4 迁移
@Audited("dept")
@Table(schema = "sys", name = "dept")
public class Dept extends AuditableEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    /** 乐观锁版本号，见 OptimisticLock */
    @Version
    private long version;

    private UUID parentId;

    @Column(nullable = false, length = 50)
    private String name;

    @Column(nullable = false)
    private int sort;

    protected Dept() {}

    public Dept(UUID parentId, String name, int sort) {
        this.parentId = parentId;
        this.name = name;
        this.sort = sort;
    }

    public void update(UUID parentId, String name, int sort) {
        this.parentId = parentId;
        this.name = name;
        this.sort = sort;
    }

    public UUID getId() {
        return id;
    }

    public UUID getParentId() {
        return parentId;
    }

    public String getName() {
        return name;
    }

    public int getSort() {
        return sort;
    }

    public long getVersion() {
        return version;
    }
}
