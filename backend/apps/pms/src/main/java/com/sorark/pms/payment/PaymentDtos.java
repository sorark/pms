package com.sorark.pms.payment;

import com.sorark.pms.invoice.PaymentStatus;
import com.sorark.pms.order.OrderDtos.CodeName;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Currency;
import java.util.List;
import java.util.UUID;

/** 入金接口的请求 / 响应，字段与前端 types/payment.ts 对齐。 */
public final class PaymentDtos {

    private PaymentDtos() {}

    /**
     * 消込：請求書と消込額・振込手数料。
     *
     * @param balance 消込前の請求書の残高（この入金の消込を除く）。画面で消込額の目安にする
     */
    public record AllocationResponse(
            UUID invoiceId,
            @Schema(nullable = true) String invoiceNumber,
            String invoiceTitle,
            String billingMonth,
            LocalDate dueDate,
            BigDecimal invoiceTotal,
            BigDecimal balance,
            BigDecimal amount,
            BigDecimal fee) {}

    public record PaymentResponse(
            UUID id,
            UUID partnerId,
            @Schema(nullable = true) CodeName partner,
            LocalDate paymentDate,
            /** 入金額 */
            BigDecimal amount,
            Currency currency,
            PaymentMethod method,
            @Schema(nullable = true) String note,
            List<AllocationResponse> allocations,
            /** 消込額の合計 */
            BigDecimal allocatedAmount,
            /** 未消込額（入金額 − 消込額） */
            BigDecimal unallocatedAmount,
            long version,
            Instant createdAt,
            @Schema(nullable = true) String createdByName,
            Instant updatedAt,
            @Schema(nullable = true) String updatedByName) {}

    /** 消込の新建 / 编辑。消込額は 0 以上（手数料だけの消込も可）、消込額 + 手数料 > 0（Service で検査） */
    public record AllocationRequest(
            @NotNull(message = "{validation.required}") UUID invoiceId,

            @NotNull(message = "{validation.required}")
            @DecimalMin(value = "0", message = "{validation.range}")
            @Digits(integer = 13, fraction = 2, message = "{validation.amount}")
            BigDecimal amount,

            /** 振込手数料（先方が差し引いた額）。省略は 0 */
            @Schema(nullable = true)
            @DecimalMin(value = "0", message = "{validation.range}")
            @Digits(integer = 13, fraction = 2, message = "{validation.amount}")
            BigDecimal fee) {}

    /** 入金の新建 / 编辑。规则与前端 paymentFormSchema 一致。消込先・金額の上限は Service で検査 */
    public record PaymentRequest(
            @NotNull(message = "{validation.required}") UUID partnerId,
            @NotNull(message = "{validation.required}") LocalDate paymentDate,

            @NotNull(message = "{validation.required}")
            @DecimalMin(value = "0", inclusive = false, message = "{validation.range}")
            @Digits(integer = 13, fraction = 2, message = "{validation.amount}")
            BigDecimal amount,

            @Schema(nullable = true) Currency currency,
            @NotNull(message = "{validation.required}") PaymentMethod method,

            @Schema(nullable = true) @Size(max = 500, message = "{validation.size}")
            String note,

            @NotNull(message = "{validation.required}") @Size(max = 100, message = "{validation.size}")
            List<@Valid @NotNull AllocationRequest> allocations,

            @Schema(nullable = true) Long version) {

        PaymentRequest normalized() {
            return new PaymentRequest(
                    partnerId,
                    paymentDate,
                    amount,
                    currency,
                    method,
                    note == null || note.isBlank() ? null : note.trim(),
                    allocations,
                    version);
        }
    }

    /**
     * 消込できる請求書：顧客の確定した請求書のうち残高があるもの（支払期限順）。
     *
     * @param balance 残高（paymentId を指定したときはその入金の消込を除いた残高）
     */
    public record OpenInvoiceResponse(
            UUID id,
            String number,
            String title,
            String billingMonth,
            LocalDate dueDate,
            Currency currency,
            BigDecimal total,
            BigDecimal balance,
            PaymentStatus paymentStatus,
            boolean overdue) {}

    /**
     * 列表查询参数。
     *
     * @param keyword 顧客名・カナ・略称、備考
     * @param from 入金日（以降）
     * @param to 入金日（以前）
     * @param unallocated true のとき未消込額がある入金のみ
     * @param sort 形如 paymentDate.desc / amount.asc，默认 paymentDate.desc
     */
    public record PaymentQuery(
            Integer page,
            Integer pageSize,
            String keyword,
            UUID partnerId,
            LocalDate from,
            LocalDate to,
            Boolean unallocated,
            /** AI 条件：ai 视图上的 SQL 条件式（AI 筛选生成；需要 AI 的使用权限，以用户的权限只读执行） */
            String aiWhere,
            String sort) {}
}
