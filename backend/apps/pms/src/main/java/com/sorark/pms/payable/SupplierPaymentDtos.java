package com.sorark.pms.payable;

import com.sorark.pms.invoice.PaymentStatus;
import com.sorark.pms.order.OrderDtos.CodeName;
import com.sorark.pms.partner.TransferFeeBearer;
import com.sorark.pms.payment.PaymentMethod;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Currency;
import java.util.List;
import java.util.UUID;

/** 支払（協力会社への支払）接口的请求 / 响应，字段与前端 types/supplier-payment.ts 对齐。 */
public final class SupplierPaymentDtos {

    private SupplierPaymentDtos() {}

    /**
     * 消込：仕入と消込額・振込手数料。
     *
     * @param balance 消込前の仕入の残高（この支払の消込を除く）。画面で消込額の目安にする
     */
    public record SupplierAllocationResponse(
            UUID billId,
            @Schema(nullable = true) String billNumber,
            /** 発注（番号・件名） */
            @Schema(nullable = true) CodeName purchaseOrder,
            String billingMonth,
            @Schema(nullable = true) LocalDate dueDate,
            BigDecimal billTotal,
            BigDecimal balance,
            BigDecimal amount,
            BigDecimal fee) {}

    public record SupplierPaymentResponse(
            UUID id,
            UUID partnerId,
            @Schema(nullable = true) CodeName partner,
            /** 仕入先の振込手数料の負担 */
            @Schema(nullable = true) TransferFeeBearer transferFeeBearer,
            LocalDate paymentDate,
            /** 支払額（振り込んだ額 = 消込額の合計） */
            BigDecimal amount,
            /** 先方負担で差し引いた振込手数料の合計 */
            BigDecimal fee,
            Currency currency,
            PaymentMethod method,
            @Schema(nullable = true) String note,
            List<SupplierAllocationResponse> allocations,
            long version,
            Instant createdAt,
            @Schema(nullable = true) String createdByName,
            Instant updatedAt,
            @Schema(nullable = true) String updatedByName) {}

    /** 消込の新建 / 编辑。消込額は 0 以上（手数料だけの消込も可）、消込額 + 手数料 > 0（Service で検査） */
    public record SupplierAllocationRequest(
            @NotNull(message = "{validation.required}") UUID billId,

            @NotNull(message = "{validation.required}")
            @DecimalMin(value = "0", message = "{validation.range}")
            @Digits(integer = 13, fraction = 2, message = "{validation.amount}")
            BigDecimal amount,

            /** 振込手数料（先方負担で差し引いた額）。省略は 0 */
            @Schema(nullable = true)
            @DecimalMin(value = "0", message = "{validation.range}")
            @Digits(integer = 13, fraction = 2, message = "{validation.amount}")
            BigDecimal fee) {}

    /** 支払の新建 / 编辑。规则与前端 supplierPaymentFormSchema 一致。支払額は消込額の合計。消込先・残高は Service で検査 */
    public record SupplierPaymentRequest(
            @NotNull(message = "{validation.required}") UUID partnerId,
            @NotNull(message = "{validation.required}") LocalDate paymentDate,
            @Schema(nullable = true) Currency currency,
            @NotNull(message = "{validation.required}") PaymentMethod method,

            @Schema(nullable = true) @Size(max = 500, message = "{validation.size}")
            String note,

            @NotEmpty(message = "{validation.required}") @Size(max = 100, message = "{validation.size}")
            List<@Valid @NotNull SupplierAllocationRequest> allocations,

            @Schema(nullable = true) Long version) {

        SupplierPaymentRequest normalized() {
            return new SupplierPaymentRequest(
                    partnerId,
                    paymentDate,
                    currency,
                    method,
                    note == null || note.isBlank() ? null : note.trim(),
                    allocations,
                    version);
        }
    }

    /**
     * 一括支払登録：選んだ仕入の残高を仕入先ごとに一回の振込として登録する。先方負担の仕入先は自社情報の振込手数料を差し引く。
     *
     * @param billIds 確定した残高のある仕入（最大 200 件）
     */
    public record SupplierPaymentBatchRequest(
            @NotNull(message = "{validation.required}") LocalDate paymentDate,

            @NotEmpty(message = "{validation.required}") @Size(max = 200, message = "{validation.size}")
            List<@NotNull UUID> billIds) {}

    /**
     * 消込できる仕入：仕入先の確定した仕入で残高があるもの（支払予定日順）。
     *
     * @param balance 残高（paymentId を指定したときはその支払の消込を除いた残高）
     */
    public record OpenBillResponse(
            UUID id,
            String number,
            @Schema(nullable = true) CodeName purchaseOrder,
            String billingMonth,
            @Schema(nullable = true) String supplierInvoiceNo,
            LocalDate dueDate,
            Currency currency,
            BigDecimal total,
            BigDecimal balance,
            PaymentStatus paymentStatus,
            boolean overdue) {}

    /**
     * 列表查询参数。
     *
     * @param keyword 仕入先名・カナ・略称、備考
     * @param from 支払日（以降）
     * @param to 支払日（以前）
     * @param method transfer / other
     * @param sort 形如 paymentDate.desc / amount.asc，默认 paymentDate.desc
     */
    public record SupplierPaymentQuery(
            Integer page,
            Integer pageSize,
            String keyword,
            UUID partnerId,
            LocalDate from,
            LocalDate to,
            String method,
            String sort) {}
}
