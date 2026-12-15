package com.sorark.pms.expense;

import com.sorark.pms.expense.ExpenseDtos.ExpensePayRequest;
import com.sorark.pms.expense.ExpenseDtos.ExpensePayResponse;
import com.sorark.pms.expense.ExpenseDtos.ExpenseQuery;
import com.sorark.pms.expense.ExpenseDtos.ExpenseRequest;
import com.sorark.pms.expense.ExpenseDtos.ExpenseResponse;
import com.sorark.pms.expense.ExpenseDtos.ExpenseResubmitRequest;
import com.sorark.pms.expense.ExpenseDtos.ExpenseReturnRequest;
import com.sorark.pms.expense.ExpenseDtos.ExpenseVersionRequest;
import com.sorark.pms.expense.ExpenseDtos.TravelExpenseRequest;
import com.sorark.raku.core.api.PageResult;
import com.sorark.raku.system.approval.ApprovalDtos.ApprovalResponse;
import com.sorark.raku.system.audit.AuditLog;
import jakarta.validation.Valid;
import java.nio.charset.Charset;
import java.util.List;
import java.util.UUID;
import org.springdoc.core.annotations.ParameterObject;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * 経費精算・旅費交通費精算（/travel で新規・修正、それ以外は共通）。本人の申請はログインのみ（正社員・契約社員）、全員の分の参照は expense:view / expense:approve / expense:pay、
 * 承認は /api/approvals（expense:approve）、確認・差し戻し・支払は expense:pay。本人かどうかの判定は Service で行う。
 */
@RestController
@RequestMapping("/api/expenses")
public class ExpenseController {

    private final ExpenseService service;
    private final ExpenseZenginService zengin;

    public ExpenseController(ExpenseService service, ExpenseZenginService zengin) {
        this.service = service;
        this.zengin = zengin;
    }

    @GetMapping
    public PageResult<ExpenseResponse> list(@ParameterObject ExpenseQuery query) {
        return service.list(query);
    }

    @GetMapping("/{id}")
    public ExpenseResponse get(@PathVariable UUID id) {
        return service.get(id);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @AuditLog(value = "expense.create", target = "expense")
    public ExpenseResponse create(@Valid @RequestBody ExpenseRequest request) {
        return service.create(request);
    }

    @PutMapping("/{id}")
    @AuditLog(value = "expense.update", target = "expense")
    public ExpenseResponse update(@PathVariable UUID id, @Valid @RequestBody ExpenseRequest request) {
        return service.update(id, request);
    }

    /** 旅費交通費精算の新規（本人、社員ごと・月ごとに 1 件） */
    @PostMapping("/travel")
    @ResponseStatus(HttpStatus.CREATED)
    @AuditLog(value = "expense.create", target = "expense")
    public ExpenseResponse createTravel(@Valid @RequestBody TravelExpenseRequest request) {
        return service.createTravel(request);
    }

    @PutMapping("/travel/{id}")
    @AuditLog(value = "expense.update", target = "expense")
    public ExpenseResponse updateTravel(@PathVariable UUID id, @Valid @RequestBody TravelExpenseRequest request) {
        return service.updateTravel(id, request);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @AuditLog(value = "expense.delete", target = "expense")
    public void delete(@PathVariable UUID id, @RequestParam long version) {
        service.delete(id, version);
    }

    /** 承認申請（本人）。承認・差し戻し等は /api/approvals */
    @PostMapping("/{id}/approval")
    @ResponseStatus(HttpStatus.CREATED)
    @AuditLog(value = "approval.submit", target = "approval")
    public ApprovalResponse submit(@PathVariable UUID id, @Valid @RequestBody ExpenseVersionRequest request) {
        return service.submit(id, request.version());
    }

    /** 差し戻し後、修正して再申請 */
    @PutMapping("/approvals/{approvalId}")
    @AuditLog(value = "approval.resubmit", target = "approval")
    public ApprovalResponse resubmit(
            @PathVariable UUID approvalId, @Valid @RequestBody ExpenseResubmitRequest request) {
        return service.resubmit(approvalId, request.version());
    }

    /** 経理の確認（承認済み → 確認済み） */
    @PostMapping("/{id}/confirm")
    @PreAuthorize("hasAuthority('expense:pay')")
    @AuditLog(value = "expense.confirm", target = "expense")
    public ExpenseResponse confirm(@PathVariable UUID id, @Valid @RequestBody ExpenseVersionRequest request) {
        return service.confirm(id, request.version());
    }

    /** 経理の差し戻し（承認済み → 入力中、理由を本人に通知） */
    @PostMapping("/{id}/return")
    @PreAuthorize("hasAuthority('expense:pay')")
    @AuditLog(value = "expense.return", target = "expense")
    public ExpenseResponse returnToApplicant(@PathVariable UUID id, @Valid @RequestBody ExpenseReturnRequest request) {
        return service.returnToApplicant(id, request);
    }

    /** 支払の登録（経理確認済み → 支払済み、本人に支払日を通知） */
    @PostMapping("/pay")
    @PreAuthorize("hasAuthority('expense:pay')")
    @AuditLog(value = "expense.pay", target = "expense")
    public ExpensePayResponse pay(@Valid @RequestBody ExpensePayRequest request) {
        return new ExpensePayResponse(service.pay(request));
    }

    /** 支払の取消（支払済み → 経理確認済み） */
    @PostMapping("/{id}/cancel-payment")
    @PreAuthorize("hasAuthority('expense:pay')")
    @AuditLog(value = "expense.cancelPayment", target = "expense")
    public ExpenseResponse cancelPayment(@PathVariable UUID id, @Valid @RequestBody ExpenseVersionRequest request) {
        return service.cancelPayment(id, request.version());
    }

    /** 全銀協フォーマットの総合振込データ（Shift_JIS、社員ごとに合計）。振込口座を含むので employee:bank も必要 */
    @GetMapping("/zengin")
    @PreAuthorize("hasAuthority('expense:pay') and hasAuthority('employee:bank')")
    @AuditLog(value = "expense.zengin", target = "expense")
    public ResponseEntity<byte[]> zengin(@RequestParam List<UUID> ids) {
        var file = zengin.transferFile(ids);
        return ResponseEntity.ok()
                .header(
                        HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.attachment()
                                .filename(file.filename())
                                .build()
                                .toString())
                .contentType(new MediaType("text", "plain", Charset.forName("Shift_JIS")))
                .body(file.content());
    }
}
