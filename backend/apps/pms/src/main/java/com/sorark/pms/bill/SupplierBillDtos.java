package com.sorark.pms.bill;

import com.sorark.pms.invoice.InvoiceDtos.TaxSummary;
import com.sorark.pms.invoice.PaymentStatus;
import com.sorark.pms.invoice.TaxCategory;
import com.sorark.pms.order.OrderDtos.CodeName;
import com.sorark.pms.order.OrderUnit;
import com.sorark.pms.payment.PaymentMethod;
import com.sorark.raku.system.file.FileDtos.FileResponse;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Currency;
import java.util.List;
import java.util.UUID;

/** 仕入接口的请求 / 响应，字段与前端 types/supplier-bill.ts 对齐。対象月は yyyy-MM。 */
public final class SupplierBillDtos {

    private SupplierBillDtos() {}

    /** 対象月の形式 */
    static final String MONTH = "\\d{4}-(0[1-9]|1[0-2])";

    public record SupplierBillLineResponse(
            UUID id,
            @Schema(nullable = true) UUID purchaseLineId,
            String item,
            @Schema(nullable = true) UUID employeeId,
            @Schema(nullable = true) CodeName employee,
            OrderUnit unit,
            BigDecimal unitPrice,
            BigDecimal quantity,
            BigDecimal amount,
            TaxCategory taxCategory,
            @Schema(nullable = true) BigDecimal workHours,
            @Schema(nullable = true) BigDecimal lowerHours,
            @Schema(nullable = true) BigDecimal upperHours,
            @Schema(nullable = true) BigDecimal excessRate,
            @Schema(nullable = true) BigDecimal deductionRate,
            /** 精算額（超過は正、控除は負） */
            @Schema(nullable = true) BigDecimal settlementAmount,
            @Schema(nullable = true) String note,
            /**
             * 対象月の承認済み作業時間（発注明細の対応する受注明細の作業表、要員がいればその人の分。承認済みの作業がなければ null）。
             * 稼働時間・時間数と違えば画面で注意
             */
            @Schema(nullable = true) BigDecimal approvedHours) {}

    public record SupplierBillResponse(
            UUID id,
            /** 仕入番号（B2026-0001） */
            String number,
            UUID purchaseOrderId,
            /** 発注（番号・件名） */
            @Schema(nullable = true) CodeName purchaseOrder,
            UUID partnerId,
            @Schema(nullable = true) CodeName partner,
            /** 仕入先の適格請求書発行事業者の登録番号（未登録は null） */
            @Schema(nullable = true) String partnerInvoiceNumber,
            /** 発注の担当部署・担当者 */
            @Schema(nullable = true) CodeName dept,
            @Schema(nullable = true) CodeName owner,
            /** 対象月 yyyy-MM */
            String billingMonth,
            LocalDate billDate,
            @Schema(nullable = true) String supplierInvoiceNo,
            LocalDate dueDate,
            SupplierBillStatus status,
            Currency currency,
            TaxRounding taxRounding,
            /** 小計（税抜） */
            BigDecimal subtotal,
            BigDecimal tax,
            /** 合計（税込） */
            BigDecimal total,
            List<TaxSummary> taxes,
            /** 支払済み額（消込額 + 先方負担の手数料） */
            BigDecimal paidAmount,
            /** 残高（合計 − 支払済み額） */
            BigDecimal balance,
            /** 支払状況（確定した仕入のみ。下書きは null） */
            @Schema(nullable = true) PaymentStatus paymentStatus,
            /** この仕入への支払（支払日順） */
            List<BillPayment> payments,
            List<SupplierBillLineResponse> lines,
            List<FileResponse> files,
            @Schema(nullable = true) String note,
            @Schema(nullable = true) Instant confirmedAt,
            @Schema(nullable = true) String confirmedByName,
            long version,
            Instant createdAt,
            @Schema(nullable = true) String createdByName,
            Instant updatedAt,
            @Schema(nullable = true) String updatedByName) {}

    /**
     * 仕入への支払（消込）。
     *
     * @param amount 振り込んだ額（消込額）
     * @param fee 先方負担で差し引いた振込手数料
     */
    public record BillPayment(
            UUID paymentId, LocalDate paymentDate, PaymentMethod method, BigDecimal amount, BigDecimal fee) {}

    /**
     * 仕入明細の新建 / 编辑。规则与前端 supplierBillLineSchema 一致。id は既存の明細を編集するとき。
     * purchaseLineId は仕入の発注の明細のみ（Service で検査）、要員は発注明細から写し、稼働時間は発注明細が上下割のときだけ使う
     */
    public record SupplierBillLineRequest(
            @Schema(nullable = true) UUID id,
            @Schema(nullable = true) UUID purchaseLineId,

            @NotBlank(message = "{validation.required}") @Size(max = 100, message = "{validation.size}")
            String item,

            @NotNull(message = "{validation.required}") OrderUnit unit,

            @NotNull(message = "{validation.required}")
            @DecimalMin(value = "0", message = "{validation.range}")
            @Digits(integer = 13, fraction = 2, message = "{validation.amount}")
            BigDecimal unitPrice,

            /** 0 以上（時間の実績など確定前に入力するものは 0 のまま下書きにできる）、小数 2 位まで */
            @NotNull(message = "{validation.required}")
            @DecimalMin(value = "0", message = "{validation.range}")
            @Digits(integer = 7, fraction = 2, message = "{validation.quantity}")
            BigDecimal quantity,

            @NotNull(message = "{validation.required}") TaxCategory taxCategory,

            /** 稼働時間（0〜999.99、小数 2 位まで） */
            @Schema(nullable = true)
            @DecimalMin(value = "0", message = "{validation.range}")
            @DecimalMax(value = "999.99", message = "{validation.range}")
            @Digits(integer = 3, fraction = 2, message = "{validation.workHours}")
            BigDecimal workHours,

            @Schema(nullable = true) @Size(max = 500, message = "{validation.size}")
            String note) {

        SupplierBillLineRequest normalized() {
            return new SupplierBillLineRequest(
                    id, purchaseLineId, item.trim(), unit, unitPrice, quantity, taxCategory, workHours, blank(note));
        }
    }

    /**
     * 仕入（下書き）の新建 / 编辑。规则与前端 supplierBillFormSchema 一致。発注・対象月は新建時のみ指定でき、編集では変えられない。
     * 支払予定日は省略すると発注の支払条件から計算、端数処理は省略すると切り捨て
     */
    public record SupplierBillRequest(
            @NotNull(message = "{validation.required}") UUID purchaseOrderId,

            /** yyyy-MM */
            @NotBlank(message = "{validation.required}") @Pattern(regexp = MONTH, message = "{validation.month}")
            String billingMonth,

            @NotNull(message = "{validation.required}") LocalDate billDate,

            @Schema(nullable = true) @Size(max = 50, message = "{validation.size}")
            String supplierInvoiceNo,

            @Schema(nullable = true) LocalDate dueDate,
            @Schema(nullable = true) TaxRounding taxRounding,

            @NotNull(message = "{error.invoiceLinesRequired}")
            @Size(min = 1, max = 100, message = "{error.invoiceLinesSize}")
            List<@Valid @NotNull SupplierBillLineRequest> lines,

            @Schema(nullable = true) @Size(max = 20, message = "{validation.size}")
            List<@NotNull UUID> files,

            @Schema(nullable = true) @Size(max = 1000, message = "{validation.size}")
            String note,

            @Schema(nullable = true) Long version) {

        SupplierBillRequest normalized() {
            return new SupplierBillRequest(
                    purchaseOrderId,
                    billingMonth,
                    billDate,
                    blank(supplierInvoiceNo),
                    dueDate,
                    taxRounding == null ? TaxRounding.DOWN : taxRounding,
                    lines.stream().map(SupplierBillLineRequest::normalized).toList(),
                    files == null ? List.of() : files.stream().distinct().toList(),
                    blank(note),
                    version);
        }
    }

    /** 発注から作成：発注と対象月（明細は発注明細のうち対象月に期間が重なるもの） */
    public record SupplierBillGenerateRequest(
            @NotNull(message = "{validation.required}") UUID purchaseOrderId,

            @NotBlank(message = "{validation.required}") @Pattern(regexp = MONTH, message = "{validation.month}")
            String month) {}

    /** 確定：読み取り時の版本号 */
    public record SupplierBillConfirmRequest(
            @NotNull(message = "{validation.required}") Long version) {}

    /** 下書きに戻す：読み取り時の版本号と理由（登録した人に通知する） */
    public record SupplierBillReopenRequest(
            @NotNull(message = "{validation.required}") Long version,

            @NotBlank(message = "{validation.required}") @Size(max = 500, message = "{validation.size}")
            String reason) {}

    /** 仕入登録の候補：対象月に期間が重なる発注済み・完了の発注のうち、その月の仕入がまだないもの */
    public record SupplierBillCandidate(
            UUID purchaseOrderId,
            String number,
            String title,
            @Schema(nullable = true) CodeName partner,
            @Schema(nullable = true) CodeName dept,
            @Schema(nullable = true) CodeName owner,
            Currency currency,
            BigDecimal amount) {}

    /**
     * 列表查询参数。
     *
     * @param keyword 仕入番号、先方請求番号、発注番号・件名、仕入先
     * @param month 対象月 yyyy-MM
     * @param status draft / confirmed
     * @param sort 形如 billingMonth.desc / dueDate.asc / total.desc，默认 billingMonth.desc
     */
    public record SupplierBillQuery(
            Integer page,
            Integer pageSize,
            String keyword,
            String month,
            UUID partnerId,
            UUID purchaseOrderId,
            UUID deptId,
            String status,
            /** 支払状況 unpaid / partial / paid、open は残高あり（未払・一部支払）。いずれも確定した仕入のみ */
            String paymentStatus,
            /** 支払予定日（以前） */
            LocalDate dueTo,
            String sort) {}

    private static String blank(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }
}
