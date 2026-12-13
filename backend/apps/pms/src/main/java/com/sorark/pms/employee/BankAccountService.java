package com.sorark.pms.employee;

import com.sorark.pms.bank.BankMaster;
import com.sorark.pms.employee.BankAccountDtos.BankAccountRequest;
import com.sorark.pms.employee.BankAccountDtos.BankAccountResponse;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.core.error.OptimisticLock;
import com.sorark.raku.system.notification.Notification;
import com.sorark.raku.system.notification.NotificationService;
import com.sorark.raku.system.user.UserNames;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 社員の振込口座（管理者による登録・変更・削除）。変更は本人に通知する（ログインユーザーが紐付いている場合、メールも送る）：
 * 本人の知らないうちに口座が変えられた場合にすぐ気付けるように。
 */
@Service
@Transactional(readOnly = true)
public class BankAccountService {

    static final String REGISTERED = "employee.bankAccount.registered";
    static final String CHANGED = "employee.bankAccount.changed";
    static final String DELETED = "employee.bankAccount.deleted";

    private final EmployeeBankAccountRepository repository;
    private final EmployeeRepository employees;
    private final NotificationService notifications;
    private final UserNames userNames;
    private final BankMaster banks;

    public BankAccountService(
            EmployeeBankAccountRepository repository,
            EmployeeRepository employees,
            NotificationService notifications,
            UserNames userNames,
            BankMaster banks) {
        this.banks = banks;
        this.repository = repository;
        this.employees = employees;
        this.notifications = notifications;
        this.userNames = userNames;
    }

    /** 未登録の場合は空 */
    public Optional<BankAccountResponse> get(UUID employeeId) {
        employee(employeeId);
        return repository.findByEmployeeId(employeeId).map(this::toResponse);
    }

    /** 登録（version なし）または変更（version あり） */
    @Transactional
    public BankAccountResponse save(UUID employeeId, BankAccountRequest request) {
        var employee = employee(employeeId);
        requireEligible(employee);
        var r = request.normalized();
        r = r.withNames(banks.names(r.bankCode(), r.branchCode()));
        if (!BankAccountRequest.HOLDER.matcher(r.accountHolder()).matches())
            throw ApiException.badRequest("validation.accountHolder").withField("accountHolder");
        var current = repository.findByEmployeeId(employeeId);
        EmployeeBankAccount account;
        if (current.isEmpty()) {
            // 画面を開いた後に他の人が削除した場合
            if (r.version() != null) throw new ApiException(HttpStatus.CONFLICT, OptimisticLock.ERROR_CODE);
            account = repository.save(new EmployeeBankAccount(employeeId, r));
        } else {
            account = current.get();
            // version なし＝登録のつもりだったが、他の人が先に登録した
            if (r.version() == null) throw new ApiException(HttpStatus.CONFLICT, OptimisticLock.ERROR_CODE);
            OptimisticLock.check(r.version(), account.getVersion());
            account.update(r);
        }
        repository.flush();
        notifyOwner(employee, current.isEmpty() ? REGISTERED : CHANGED);
        return toResponse(account);
    }

    @Transactional
    public void delete(UUID employeeId, long version) {
        var employee = employee(employeeId);
        var account = repository
                .findByEmployeeId(employeeId)
                .orElseThrow(() -> ApiException.notFound("error.bankAccountNotFound"));
        OptimisticLock.check(version, account.getVersion());
        repository.delete(account);
        notifyOwner(employee, DELETED);
    }

    /** 振込口座は正社員・契約社員だけ（BP・個人事業主は取引先の口座に支払う） */
    static void requireEligible(Employee employee) {
        if (!employee.getType().employed()) throw ApiException.badRequest("error.bankAccountNotEligible");
    }

    /** 本人（ログインユーザー）に通知。本人が自分で操作した場合は通知されない */
    private void notifyOwner(Employee employee, String type) {
        if (employee.getUserId() == null) return;
        notifications.notify(
                employee.getUserId(), Notification.of(type, actorName()).withMail());
    }

    private String actorName() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        var id = UUID.fromString(auth.getName());
        return userNames.ofIds(List.of(id)).name(id);
    }

    private Employee employee(UUID id) {
        return employees.findById(id).orElseThrow(() -> ApiException.notFound("error.employeeNotFound"));
    }

    private BankAccountResponse toResponse(EmployeeBankAccount a) {
        return BankAccountResponse.from(a, userNames.of(a));
    }
}
