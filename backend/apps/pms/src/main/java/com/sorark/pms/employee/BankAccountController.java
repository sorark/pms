package com.sorark.pms.employee;

import com.sorark.pms.employee.BankAccountDtos.BankAccountRequest;
import com.sorark.pms.employee.BankAccountDtos.BankAccountResponse;
import com.sorark.raku.system.audit.AuditLog;
import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** 社員の振込口座（権限 employee:bank）。社員の一覧・詳細の接口には口座を含めない。 */
@RestController
// 路径变量为 id：操作日志的对象（社員）取自 id
@RequestMapping("/api/employees/{id}/bank-account")
@PreAuthorize("hasAuthority('employee:bank')")
public class BankAccountController {

    private final BankAccountService service;

    public BankAccountController(BankAccountService service) {
        this.service = service;
    }

    /** 未登録の場合は 204 */
    @GetMapping
    public ResponseEntity<BankAccountResponse> get(@PathVariable UUID id) {
        return service.get(id)
                .map(ResponseEntity::ok)
                .orElseGet(() -> ResponseEntity.noContent().build());
    }

    /** 登録（version なし）・変更（version あり） */
    @PutMapping
    @AuditLog(value = "employee.bankAccount.save", target = "employee")
    public BankAccountResponse save(@PathVariable UUID id, @Valid @RequestBody BankAccountRequest request) {
        return service.save(id, request);
    }

    @DeleteMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @AuditLog(value = "employee.bankAccount.delete", target = "employee")
    public void delete(@PathVariable UUID id, @RequestParam long version) {
        service.delete(id, version);
    }
}
