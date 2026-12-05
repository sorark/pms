package com.sorark.pms.employee;

import com.sorark.pms.employee.BankAccountDtos.BankAccountResponse;
import com.sorark.pms.employee.EmployeeChangeDtos.BankAccountChangeRequest;
import com.sorark.pms.employee.EmployeeChangeDtos.ProfileChangeRequest;
import com.sorark.pms.employee.MyEmployeeDtos.MyContactRequest;
import com.sorark.pms.employee.MyEmployeeDtos.MyEmployeeResponse;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.system.approval.ApprovalDtos.ApprovalResponse;
import com.sorark.raku.system.audit.AuditLog;
import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** マイページ（ログインのみ。自分に紐付く社員の情報だけを扱う）。社員が紐付いていないユーザーは 404。 */
@RestController
@RequestMapping("/api/me")
public class MyEmployeeController {

    private final MyEmployeeService service;

    public MyEmployeeController(MyEmployeeService service) {
        this.service = service;
    }

    @GetMapping("/employee")
    public MyEmployeeResponse employee(Authentication auth) {
        return service.get(userId(auth));
    }

    /** 連絡先の変更（承認不要、人事担当に通知） */
    @PutMapping("/employee/contact")
    @AuditLog(value = "employee.contact.update", target = "employee")
    public MyEmployeeResponse updateContact(@Valid @RequestBody MyContactRequest request, Authentication auth) {
        return service.updateContact(userId(auth), request);
    }

    /** 自分の振込口座（参照のみ）：未登録は 204 */
    @GetMapping("/bank-account")
    public ResponseEntity<BankAccountResponse> bankAccount(Authentication auth) {
        return service.bankAccount(userId(auth))
                .map(ResponseEntity::ok)
                .orElseGet(() -> ResponseEntity.noContent().build());
    }

    /** 氏名・カナ・ローマ字・生年月日・性別の変更申請（人事担当が承認すると反映） */
    @PostMapping("/profile-requests")
    @ResponseStatus(HttpStatus.CREATED)
    @AuditLog(value = "approval.submit", target = "approval")
    public ApprovalResponse requestProfile(@Valid @RequestBody ProfileChangeRequest request, Authentication auth) {
        return service.submitProfile(userId(auth), request);
    }

    /** 差し戻し後の再申請（version は申請の版） */
    @PutMapping("/profile-requests/{id}")
    @AuditLog(value = "approval.resubmit", target = "approval")
    public ApprovalResponse resubmitProfile(
            @PathVariable UUID id,
            @RequestParam long version,
            @Valid @RequestBody ProfileChangeRequest request,
            Authentication auth) {
        return service.resubmitProfile(userId(auth), id, version, request);
    }

    /** 振込口座の登録・変更申請（口座担当が承認すると反映） */
    @PostMapping("/bank-account-requests")
    @ResponseStatus(HttpStatus.CREATED)
    @AuditLog(value = "approval.submit", target = "approval")
    public ApprovalResponse requestBankAccount(
            @Valid @RequestBody BankAccountChangeRequest request, Authentication auth) {
        return service.submitBankAccount(userId(auth), request);
    }

    @PutMapping("/bank-account-requests/{id}")
    @AuditLog(value = "approval.resubmit", target = "approval")
    public ApprovalResponse resubmitBankAccount(
            @PathVariable UUID id,
            @RequestParam long version,
            @Valid @RequestBody BankAccountChangeRequest request,
            Authentication auth) {
        return service.resubmitBankAccount(userId(auth), id, version, request);
    }

    private static UUID userId(Authentication auth) {
        try {
            return UUID.fromString(auth.getName());
        } catch (IllegalArgumentException | NullPointerException e) {
            throw new ApiException(HttpStatus.FORBIDDEN, "error.forbidden");
        }
    }
}
