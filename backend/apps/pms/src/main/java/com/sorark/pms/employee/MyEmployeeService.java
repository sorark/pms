package com.sorark.pms.employee;

import com.sorark.pms.PmsPermissions;
import com.sorark.pms.dept.DeptRepository;
import com.sorark.pms.employee.BankAccountDtos.BankAccountResponse;
import com.sorark.pms.employee.MyEmployeeDtos.MyContactRequest;
import com.sorark.pms.employee.MyEmployeeDtos.MyEmployeeResponse;
import com.sorark.pms.position.PositionRepository;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.core.error.OptimisticLock;
import com.sorark.raku.system.RakuSystemProperties;
import com.sorark.raku.system.notification.Notification;
import com.sorark.raku.system.notification.NotificationService;
import com.sorark.raku.system.permission.PermissionHolders;
import java.time.Clock;
import java.time.LocalDate;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * マイページ：ログインユーザーに紐付く社員の情報。
 *
 * <ul>
 *   <li>本人が直接変更できるのは連絡先（電話・郵便番号・住所・最寄駅）だけ。変更すると人事担当（employee:edit）に通知
 *   <li>氏名・生年月日・口座などの変更は申請（承認）で行う
 * </ul>
 */
@Service
@Transactional(readOnly = true)
public class MyEmployeeService {

    private final EmployeeRepository repository;
    private final DeptRepository depts;
    private final PositionRepository positions;
    private final BankAccountService bankAccounts;
    private final NotificationService notifications;
    private final PermissionHolders holders;
    private final RakuSystemProperties system;
    private final Clock clock;

    public MyEmployeeService(
            EmployeeRepository repository,
            DeptRepository depts,
            PositionRepository positions,
            BankAccountService bankAccounts,
            NotificationService notifications,
            PermissionHolders holders,
            RakuSystemProperties system,
            Clock clock) {
        this.repository = repository;
        this.depts = depts;
        this.positions = positions;
        this.bankAccounts = bankAccounts;
        this.notifications = notifications;
        this.holders = holders;
        this.system = system;
        this.clock = clock;
    }

    public MyEmployeeResponse get(UUID userId) {
        return toResponse(find(userId));
    }

    @Transactional
    public MyEmployeeResponse updateContact(UUID userId, MyContactRequest request) {
        var r = request.normalized();
        var employee = find(userId);
        OptimisticLock.check(r.version(), employee.getVersion());
        var changed = !Objects.equals(employee.getPhone(), r.phone())
                || !Objects.equals(employee.getPostalCode(), r.postalCode())
                || !Objects.equals(employee.getAddress(), r.address())
                || !Objects.equals(employee.getNearestStation(), r.nearestStation());
        employee.updateContact(r.phone(), r.postalCode(), r.address(), r.nearestStation());
        repository.flush();
        if (changed) {
            // 本人が人事担当の場合も、他の担当者（いなければ管理者）に知らせる
            notifications.notify(
                    holders.recipients(PmsPermissions.EMPLOYEE_EDIT, Set.of(userId)),
                    Notification.of("employee.contactChanged", employee.getName())
                            .link("/employees/" + employee.getId())
                            .withMail());
        }
        return toResponse(employee);
    }

    /** 本人の振込口座（参照のみ）。未登録は空 */
    public Optional<BankAccountResponse> bankAccount(UUID userId) {
        return bankAccounts.get(find(userId).getId());
    }

    private Employee find(UUID userId) {
        return repository.findByUserId(userId).orElseThrow(() -> ApiException.notFound("error.myEmployeeNotFound"));
    }

    private MyEmployeeResponse toResponse(Employee e) {
        var deptName = e.getDeptId() == null
                ? null
                : depts.findById(e.getDeptId()).map(d -> d.getName()).orElse(null);
        var positionName = e.getPositionId() == null
                ? null
                : positions.findById(e.getPositionId()).map(p -> p.getName()).orElse(null);
        var today = LocalDate.now(clock.withZone(system.zone()));
        return new MyEmployeeResponse(
                e.getId(),
                e.getCode(),
                e.getType(),
                e.getName(),
                e.getNameKana(),
                e.getNameRomaji(),
                e.getGender(),
                e.getBirthDate(),
                deptName,
                positionName,
                e.getCompany(),
                e.getHireDate(),
                e.getRetireDate(),
                e.status(today),
                e.getEmail(),
                e.getPhone(),
                e.getPostalCode(),
                e.getAddress(),
                e.getNearestStation(),
                e.getVersion(),
                e.getUpdatedAt());
    }
}
