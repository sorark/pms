package com.sorark.pms.bill;

import com.sorark.pms.bill.SupplierBillDtos.SupplierBillCandidate;
import com.sorark.pms.bill.SupplierBillDtos.SupplierBillConfirmRequest;
import com.sorark.pms.bill.SupplierBillDtos.SupplierBillGenerateRequest;
import com.sorark.pms.bill.SupplierBillDtos.SupplierBillQuery;
import com.sorark.pms.bill.SupplierBillDtos.SupplierBillReopenRequest;
import com.sorark.pms.bill.SupplierBillDtos.SupplierBillRequest;
import com.sorark.pms.bill.SupplierBillDtos.SupplierBillResponse;
import com.sorark.raku.core.api.PageResult;
import com.sorark.raku.system.audit.AuditLog;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springdoc.core.annotations.ParameterObject;
import org.springframework.http.HttpStatus;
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
 * 仕入（協力会社の請求書の計上）。参照は purchase:view、下書きの登録・編集は purchase:edit、
 * 確定・下書きに戻すのは payable:edit（経理）。
 */
@RestController
@RequestMapping("/api/supplier-bills")
public class SupplierBillController {

    private final SupplierBillService service;

    public SupplierBillController(SupplierBillService service) {
        this.service = service;
    }

    /** 支払予定（買掛金画面）は経理（payable:view）も見る */
    @GetMapping
    @PreAuthorize("hasAnyAuthority('purchase:view', 'payable:view')")
    public PageResult<SupplierBillResponse> list(@ParameterObject SupplierBillQuery query) {
        return service.list(query);
    }

    /** 仕入登録の候補（対象月 yyyy-MM に期間が重なり、その月の仕入がまだない発注済み・完了の発注） */
    @GetMapping("/candidates")
    @PreAuthorize("hasAuthority('purchase:view')")
    public List<SupplierBillCandidate> candidates(@RequestParam String month) {
        return service.candidates(month);
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAnyAuthority('purchase:view', 'payable:view')")
    public SupplierBillResponse get(@PathVariable UUID id) {
        return service.get(id);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('purchase:edit')")
    @AuditLog(value = "supplierBill.create", target = "supplierBill")
    public SupplierBillResponse create(@Valid @RequestBody SupplierBillRequest request) {
        return service.create(request);
    }

    /** 発注から作成（発注明細を引き継いだ下書き） */
    @PostMapping("/generate")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('purchase:edit')")
    @AuditLog(value = "supplierBill.create", target = "supplierBill")
    public SupplierBillResponse generate(@Valid @RequestBody SupplierBillGenerateRequest request) {
        return service.generate(request);
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('purchase:edit')")
    @AuditLog(value = "supplierBill.update", target = "supplierBill")
    public SupplierBillResponse update(@PathVariable UUID id, @Valid @RequestBody SupplierBillRequest request) {
        return service.update(id, request);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('purchase:edit')")
    @AuditLog(value = "supplierBill.delete", target = "supplierBill")
    public void delete(@PathVariable UUID id, @RequestParam long version) {
        service.delete(id, version);
    }

    /** 確定（先方の請求書と照合済み、買掛金に計上） */
    @PostMapping("/{id}/confirm")
    @PreAuthorize("hasAuthority('payable:edit')")
    @AuditLog(value = "supplierBill.confirm", target = "supplierBill")
    public SupplierBillResponse confirm(@PathVariable UUID id, @Valid @RequestBody SupplierBillConfirmRequest request) {
        return service.confirm(id, request.version());
    }

    /** 確定した仕入を下書きに戻す（理由を登録した人に通知） */
    @PostMapping("/{id}/reopen")
    @PreAuthorize("hasAuthority('payable:edit')")
    @AuditLog(value = "supplierBill.reopen", target = "supplierBill")
    public SupplierBillResponse reopen(@PathVariable UUID id, @Valid @RequestBody SupplierBillReopenRequest request) {
        return service.reopen(id, request);
    }
}
