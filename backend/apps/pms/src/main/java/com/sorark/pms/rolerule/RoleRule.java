package com.sorark.pms.rolerule;

import com.sorark.pms.employee.EmployeeType;
import com.sorark.raku.system.audit.AuditableEntity;
import com.sorark.raku.system.audit.Audited;
import jakarta.persistence.Column;
import jakarta.persistence.Convert;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.util.Collection;
import java.util.EnumSet;
import java.util.Set;
import java.util.UUID;
import org.hibernate.annotations.SoftDelete;
import org.hibernate.annotations.SoftDeleteType;

/**
 * 権限ルール：部署・役職・社員種別の条件に合う社員のログインユーザーへロールを自動付与する。
 * 条件が空の項目は「すべて」（少なくとも一つは指定する）。
 */
@Entity
@SoftDelete(strategy = SoftDeleteType.TIMESTAMP, columnName = "deleted_at")
@Audited("roleRule")
@Table(name = "role_rule")
public class RoleRule extends AuditableEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Version
    private long version;

    private UUID deptId;

    @Column(nullable = false)
    private boolean includeChildren;

    private UUID positionId;

    @Column(nullable = false)
    private boolean positionAndAbove;

    @Convert(converter = EmployeeTypesConverter.class)
    @Column(name = "employee_types", length = 100)
    private Set<EmployeeType> employeeTypes = EnumSet.noneOf(EmployeeType.class);

    @Column(nullable = false)
    private UUID roleId;

    @Column(length = 200)
    private String note;

    protected RoleRule() {}

    public RoleRule(RuleConditions conditions, UUID roleId, String note) {
        update(conditions, roleId, note);
    }

    public void update(RuleConditions c, UUID roleId, String note) {
        this.deptId = c.deptId();
        this.includeChildren = c.includeChildren();
        this.positionId = c.positionId();
        this.positionAndAbove = c.positionAndAbove();
        this.employeeTypes = typesOf(c.employeeTypes());
        this.roleId = roleId;
        this.note = note;
    }

    public RuleConditions conditions() {
        return new RuleConditions(deptId, includeChildren, positionId, positionAndAbove, employeeTypes);
    }

    private static Set<EmployeeType> typesOf(Collection<EmployeeType> types) {
        return types == null || types.isEmpty() ? EnumSet.noneOf(EmployeeType.class) : EnumSet.copyOf(types);
    }

    public UUID getId() {
        return id;
    }

    public long getVersion() {
        return version;
    }

    public UUID getDeptId() {
        return deptId;
    }

    public UUID getPositionId() {
        return positionId;
    }

    public UUID getRoleId() {
        return roleId;
    }

    public String getNote() {
        return note;
    }
}
