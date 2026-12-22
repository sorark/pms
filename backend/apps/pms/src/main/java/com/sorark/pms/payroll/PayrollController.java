package com.sorark.pms.payroll;

import com.sorark.pms.payroll.PayrollDtos.MyPayslipRow;
import com.sorark.pms.payroll.PayrollDtos.PayrollActionRequest;
import com.sorark.pms.payroll.PayrollDtos.PayrollRateRequest;
import com.sorark.pms.payroll.PayrollDtos.PayrollRateResponse;
import com.sorark.pms.payroll.PayrollDtos.PayrollRunCreateRequest;
import com.sorark.pms.payroll.PayrollDtos.PayrollRunDetail;
import com.sorark.pms.payroll.PayrollDtos.PayrollRunResponse;
import com.sorark.pms.payroll.PayrollDtos.PayrollRunUpdateRequest;
import com.sorark.pms.payroll.PayrollDtos.PayslipResponse;
import com.sorark.pms.payroll.PayrollDtos.PayslipUpdateRequest;
import com.sorark.pms.payroll.PayrollDtos.TaxTableImportResult;
import com.sorark.pms.payroll.PayrollDtos.TaxTableResponse;
import com.sorark.raku.core.api.PageResult;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.system.audit.AuditLog;
import com.sorark.raku.system.job.JobDtos.JobResponse;
import com.sorark.raku.system.job.JobService;
import jakarta.validation.Valid;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.context.SecurityContextHolder;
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
import org.springframework.web.multipart.MultipartFile;

/** 給与計算・料率・源泉徴収税額表（参照 payroll:view、編集 payroll:edit） */
@RestController
@RequestMapping("/api/payroll")
public class PayrollController {

    private final PayrollService service;
    private final PayrollRateService rates;
    private final WithholdingTaxTable taxTable;
    private final PayslipService slips;
    private final JobService jobs;

    public PayrollController(
            PayrollService service,
            PayrollRateService rates,
            WithholdingTaxTable taxTable,
            PayslipService slips,
            JobService jobs) {
        this.service = service;
        this.rates = rates;
        this.taxTable = taxTable;
        this.slips = slips;
        this.jobs = jobs;
    }

    // 料率・基準
    @GetMapping("/rates")
    @PreAuthorize("hasAuthority('payroll:view')")
    public List<PayrollRateResponse> rates() {
        return rates.list();
    }

    @PostMapping("/rates")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('payroll:edit')")
    @AuditLog(value = "payrollRate.create", target = "payrollRate")
    public PayrollRateResponse createRate(@Valid @RequestBody PayrollRateRequest request) {
        return rates.create(request);
    }

    @PutMapping("/rates/{id}")
    @PreAuthorize("hasAuthority('payroll:edit')")
    @AuditLog(value = "payrollRate.update", target = "payrollRate")
    public PayrollRateResponse updateRate(@PathVariable UUID id, @Valid @RequestBody PayrollRateRequest request) {
        return rates.update(id, request);
    }

    @DeleteMapping("/rates/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('payroll:edit')")
    @AuditLog(value = "payrollRate.delete", target = "payrollRate")
    public void deleteRate(@PathVariable UUID id, @RequestParam long version) {
        rates.delete(id, version);
    }

    // 源泉徴収税額表
    @GetMapping("/tax-tables")
    @PreAuthorize("hasAuthority('payroll:view')")
    public List<TaxTableResponse> taxTables() {
        return taxTable.list().stream()
                .map(t -> new TaxTableResponse(t.year(), t.rowCount(), t.note(), t.importedAt()))
                .toList();
    }

    /**
     * 税額表を取り込み、その年の税額表を置き換える。国税庁が公開している月額表の Excel（.xlsx・.xls）をそのまま、または CSV
     * （UTF-8 / Shift_JIS）
     */
    @PostMapping(value = "/tax-tables/{year}", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAuthority('payroll:edit')")
    @AuditLog(value = "taxTable.import", target = "taxTable")
    public TaxTableImportResult importTaxTable(
            @PathVariable int year, @RequestParam MultipartFile file, @RequestParam(required = false) String note) {
        if (year < 2000 || year > 2100) throw ApiException.badRequest("error.badRequest");
        if (file.getSize() > WithholdingTaxTable.MAX_BYTES)
            throw ApiException.badRequest("error.taxTableTooLarge").withField("file");
        try {
            var count = taxTable.importFile(
                    year, file.getBytes(), note == null || note.isBlank() ? null : note.strip(), currentUserId());
            return new TaxTableImportResult(year, count);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    // 給与計算
    @GetMapping("/runs")
    @PreAuthorize("hasAuthority('payroll:view')")
    public PageResult<PayrollRunResponse> runs(
            @RequestParam(required = false) Integer page, @RequestParam(required = false) Integer pageSize) {
        return service.list(page, pageSize);
    }

    @GetMapping("/runs/{id}")
    @PreAuthorize("hasAuthority('payroll:view')")
    public PayrollRunDetail run(@PathVariable UUID id) {
        return service.get(id);
    }

    @PostMapping("/runs")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('payroll:edit')")
    @AuditLog(value = "payrollRun.create", target = "payrollRun")
    public PayrollRunDetail create(@Valid @RequestBody PayrollRunCreateRequest request) {
        return service.create(request);
    }

    @PutMapping("/runs/{id}")
    @PreAuthorize("hasAuthority('payroll:edit')")
    @AuditLog(value = "payrollRun.update", target = "payrollRun")
    public PayrollRunDetail update(@PathVariable UUID id, @Valid @RequestBody PayrollRunUpdateRequest request) {
        return service.update(id, request);
    }

    @PostMapping("/runs/{id}/recalculate")
    @PreAuthorize("hasAuthority('payroll:edit')")
    @AuditLog(value = "payrollRun.recalculate", target = "payrollRun")
    public PayrollRunDetail recalculate(@PathVariable UUID id, @Valid @RequestBody PayrollActionRequest request) {
        return service.recalculate(id, request.version());
    }

    @PostMapping("/runs/{id}/confirm")
    @PreAuthorize("hasAuthority('payroll:edit')")
    @AuditLog(value = "payrollRun.confirm", target = "payrollRun")
    public PayrollRunDetail confirm(@PathVariable UUID id, @Valid @RequestBody PayrollActionRequest request) {
        return service.confirm(id, request.version());
    }

    @PostMapping("/runs/{id}/reopen")
    @PreAuthorize("hasAuthority('payroll:edit')")
    @AuditLog(value = "payrollRun.reopen", target = "payrollRun")
    public PayrollRunDetail reopen(@PathVariable UUID id, @Valid @RequestBody PayrollActionRequest request) {
        return service.reopen(id, request.version());
    }

    @DeleteMapping("/runs/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('payroll:edit')")
    @AuditLog(value = "payrollRun.delete", target = "payrollRun")
    public void delete(@PathVariable UUID id, @RequestParam long version) {
        service.delete(id, version);
    }

    @GetMapping("/runs/{runId}/payslips/{id}")
    @PreAuthorize("hasAuthority('payroll:view')")
    public PayslipResponse payslip(@PathVariable UUID runId, @PathVariable UUID id) {
        return service.payslip(runId, id);
    }

    @PutMapping("/runs/{runId}/payslips/{id}")
    @PreAuthorize("hasAuthority('payroll:edit')")
    @AuditLog(value = "payslip.update", target = "payslip")
    public PayslipResponse adjust(
            @PathVariable UUID runId, @PathVariable UUID id, @Valid @RequestBody PayslipUpdateRequest request) {
        return service.adjust(runId, id, request);
    }

    @PostMapping("/runs/{runId}/payslips/{id}/recalculate")
    @PreAuthorize("hasAuthority('payroll:edit')")
    @AuditLog(value = "payslip.recalculate", target = "payslip")
    public PayslipResponse recalculatePayslip(
            @PathVariable UUID runId, @PathVariable UUID id, @Valid @RequestBody PayrollActionRequest request) {
        return service.recalculatePayslip(runId, id, request.version());
    }

    /** 明細書 PDF（ブラウザで開く）。確定前は透かし「未確定」 */
    @GetMapping(value = "/runs/{runId}/payslips/{id}/pdf", produces = MediaType.APPLICATION_PDF_VALUE)
    @PreAuthorize("hasAuthority('payroll:view')")
    public ResponseEntity<byte[]> payslipPdf(@PathVariable UUID runId, @PathVariable UUID id) {
        return pdf(slips.pdf(runId, id));
    }

    /** 給与計算の CSV（後台任务） */
    @PostMapping("/runs/{id}/export")
    @ResponseStatus(HttpStatus.ACCEPTED)
    @PreAuthorize("hasAuthority('payroll:view')")
    @AuditLog(value = "payrollRun.export", target = "payrollRun")
    public JobResponse export(@PathVariable UUID id) {
        service.run(id);
        return jobs.submit(PayrollExportJob.TYPE, new PayrollExportJob.Params(id));
    }

    /** 給与の振込データ（総合振込の全銀形式、Shift_JIS）。確定した給与計算だけ。振込口座を含むので employee:bank も必要 */
    @GetMapping("/runs/{id}/zengin")
    @PreAuthorize("hasAuthority('payroll:edit') and hasAuthority('employee:bank')")
    @AuditLog(value = "payrollRun.zengin", target = "payrollRun")
    public ResponseEntity<byte[]> zengin(@PathVariable UUID id) {
        var file = slips.zengin(id);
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

    // 本人の給与明細（ログインしていれば誰でも。確定した自分の明細だけ）

    @GetMapping("/my")
    public List<MyPayslipRow> mine() {
        return slips.mine();
    }

    @GetMapping("/my/{id}")
    public PayslipResponse myPayslip(@PathVariable UUID id) {
        return slips.myPayslip(id);
    }

    @GetMapping(value = "/my/{id}/pdf", produces = MediaType.APPLICATION_PDF_VALUE)
    public ResponseEntity<byte[]> myPayslipPdf(@PathVariable UUID id) {
        return pdf(slips.myPdf(id));
    }

    private static ResponseEntity<byte[]> pdf(PayslipService.Pdf pdf) {
        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_PDF)
                .header(
                        HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.inline()
                                .filename(pdf.filename(), StandardCharsets.UTF_8)
                                .build()
                                .toString())
                .body(pdf.content());
    }

    private static UUID currentUserId() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        try {
            return auth == null ? null : UUID.fromString(auth.getName());
        } catch (IllegalArgumentException e) {
            return null;
        }
    }
}
