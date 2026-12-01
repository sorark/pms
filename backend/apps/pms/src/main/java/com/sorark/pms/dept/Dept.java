package com.sorark.pms.dept;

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

/** 部署（树形，parentId 为空表示最上位）。 */
@Entity
@SoftDelete(strategy = SoftDeleteType.TIMESTAMP, columnName = "deleted_at")
@Audited("dept")
@Table(name = "dept")
public class Dept extends AuditableEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Version
    private long version;

    private UUID parentId;

    @Column(nullable = false, length = 20)
    private String code;

    @Column(nullable = false, length = 50)
    private String name;

    @Column(nullable = false)
    private int sort;

    protected Dept() {}

    public Dept(UUID parentId, String code, String name, int sort) {
        update(parentId, code, name, sort);
    }

    public void update(UUID parentId, String code, String name, int sort) {
        this.parentId = parentId;
        this.code = code;
        this.name = name;
        this.sort = sort;
    }

    public UUID getId() {
        return id;
    }

    public UUID getParentId() {
        return parentId;
    }

    public String getCode() {
        return code;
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
