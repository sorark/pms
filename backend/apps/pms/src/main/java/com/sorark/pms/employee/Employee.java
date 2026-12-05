package com.sorark.pms.employee;

import com.sorark.pms.employee.EmployeeDtos.EmployeeRequest;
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
import java.time.LocalDate;
import java.util.UUID;
import org.hibernate.annotations.SoftDelete;
import org.hibernate.annotations.SoftDeleteType;

/** 社員（正社員、契約社員、個人事業主、BP）。登录账号（userId）可空。 */
@Entity
@SoftDelete(strategy = SoftDeleteType.TIMESTAMP, columnName = "deleted_at")
@Audited("employee")
@Table(name = "employee")
public class Employee extends AuditableEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Version
    private long version;

    /** 社員コード */
    @Column(nullable = false, length = 20)
    private String code;

    /** 社員種別 */
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private EmployeeType type;

    /** 氏名 */
    @Column(nullable = false, length = 50)
    private String name;

    /** 氏名カナ */
    @Column(nullable = false, length = 100)
    private String nameKana;

    /** ローマ字 */
    @Column(length = 100)
    private String nameRomaji;

    /** 性別 */
    @Enumerated(EnumType.STRING)
    @Column(length = 10)
    private Gender gender;

    /** 生年月日 */
    private LocalDate birthDate;

    /** 部署 */
    private UUID deptId;

    /** 役職 */
    private UUID positionId;

    /** 所属会社（BP・個人事業主） */
    @Column(length = 100)
    private String company;

    /** 入社日 */
    @Column(nullable = false)
    private LocalDate hireDate;

    /** 退職日（在籍中は null） */
    private LocalDate retireDate;

    /** 会社メール */
    @Column(length = 254)
    private String email;

    /** 電話番号 */
    @Column(length = 20)
    private String phone;

    /** 郵便番号（123-4567） */
    @Column(length = 8)
    private String postalCode;

    /** 住所 */
    @Column(length = 200)
    private String address;

    /** 最寄駅 */
    @Column(length = 50)
    private String nearestStation;

    /** 登录账号（sys.app_user，可空） */
    private UUID userId;

    /** 備考 */
    @Column(length = 500)
    private String note;

    protected Employee() {}

    public Employee(EmployeeRequest r) {
        update(r);
    }

    /** r 为 normalized() 后的请求 */
    public void update(EmployeeRequest r) {
        this.code = r.code();
        this.type = r.type();
        this.name = r.name();
        this.nameKana = r.nameKana();
        this.nameRomaji = r.nameRomaji();
        this.gender = r.gender();
        this.birthDate = r.birthDate();
        this.deptId = r.deptId();
        this.positionId = r.positionId();
        this.company = r.company();
        this.hireDate = r.hireDate();
        this.retireDate = r.retireDate();
        this.email = r.email();
        this.phone = r.phone();
        this.postalCode = r.postalCode();
        this.address = r.address();
        this.nearestStation = r.nearestStation();
        this.userId = r.userId();
        this.note = r.note();
    }

    /** 本人修改联系方式（マイページ）：电话、邮编、住所、最寄駅 */
    public void updateContact(String phone, String postalCode, String address, String nearestStation) {
        this.phone = phone;
        this.postalCode = postalCode;
        this.address = address;
        this.nearestStation = nearestStation;
    }

    /** 社員情報変更申請の承認時：氏名・カナ・ローマ字・性別・生年月日 */
    public void changeProfile(String name, String nameKana, String nameRomaji, Gender gender, LocalDate birthDate) {
        this.name = name;
        this.nameKana = nameKana;
        this.nameRomaji = nameRomaji;
        this.gender = gender;
        this.birthDate = birthDate;
    }

    /** 关联登录账号（从社員画面创建账号时） */
    public void linkUser(UUID userId) {
        this.userId = userId;
    }

    /** 退職日已过（不含当天）为退職 */
    public EmployeeStatus status(LocalDate today) {
        return retireDate != null && retireDate.isBefore(today) ? EmployeeStatus.RETIRED : EmployeeStatus.ACTIVE;
    }

    public UUID getId() {
        return id;
    }

    public long getVersion() {
        return version;
    }

    public String getCode() {
        return code;
    }

    public EmployeeType getType() {
        return type;
    }

    public String getName() {
        return name;
    }

    public String getNameKana() {
        return nameKana;
    }

    public String getNameRomaji() {
        return nameRomaji;
    }

    public Gender getGender() {
        return gender;
    }

    public LocalDate getBirthDate() {
        return birthDate;
    }

    public UUID getDeptId() {
        return deptId;
    }

    public UUID getPositionId() {
        return positionId;
    }

    public String getCompany() {
        return company;
    }

    public LocalDate getHireDate() {
        return hireDate;
    }

    public LocalDate getRetireDate() {
        return retireDate;
    }

    public String getEmail() {
        return email;
    }

    public String getPhone() {
        return phone;
    }

    public String getPostalCode() {
        return postalCode;
    }

    public String getAddress() {
        return address;
    }

    public String getNearestStation() {
        return nearestStation;
    }

    public UUID getUserId() {
        return userId;
    }

    public String getNote() {
        return note;
    }
}
