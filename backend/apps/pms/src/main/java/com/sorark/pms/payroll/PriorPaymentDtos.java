package com.sorark.pms.payroll;

import com.sorark.raku.core.money.Money;
import com.sorark.raku.system.user.UserNames;
import io.swagger.v3.oas.annotations.media.Schema;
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

/** 導入前の給与支払実績 */
public final class PriorPaymentDtos {

    private PriorPaymentDtos() {}

    public record PriorPaymentResponse(
            UUID id,
            UUID employeeId,
            LocalDate payDate,
            BigDecimal taxable,
            BigDecimal socialInsurance,
            BigDecimal incomeTax,
            Currency currency,
            @Schema(nullable = true) String note,
            long version,
            Instant updatedAt,
            @Schema(nullable = true) String updatedByName) {

        static PriorPaymentResponse from(PriorPayment p, UserNames.Lookup names) {
            var c = p.getCurrency();
            return new PriorPaymentResponse(
                    p.getId(),
                    p.getEmployeeId(),
                    p.getPayDate(),
                    Money.scaled(p.getTaxable(), c),
                    Money.scaled(p.getSocialInsurance(), c),
                    Money.scaled(p.getIncomeTax(), c),
                    c,
                    p.getNote(),
                    p.getVersion(),
                    p.getUpdatedAt(),
                    names.name(p.getUpdatedBy()));
        }
    }

    /** 社員・年ごとの一覧と合計 */
    public record PriorPaymentList(
            List<PriorPaymentResponse> list,
            BigDecimal taxable,
            BigDecimal socialInsurance,
            BigDecimal incomeTax,
            Currency currency) {}

    public record PriorPaymentRequest(
            @NotNull(message = "{validation.required}") LocalDate payDate,

            @NotNull(message = "{validation.required}")
            @DecimalMin(value = "0", message = "{validation.range}")
            @Digits(integer = 13, fraction = 2, message = "{validation.amount}")
            BigDecimal taxable,

            @NotNull(message = "{validation.required}")
            @DecimalMin(value = "0", message = "{validation.range}")
            @Digits(integer = 13, fraction = 2, message = "{validation.amount}")
            BigDecimal socialInsurance,

            @NotNull(message = "{validation.required}")
            @DecimalMin(value = "0", message = "{validation.range}")
            @Digits(integer = 13, fraction = 2, message = "{validation.amount}")
            BigDecimal incomeTax,

            @Schema(nullable = true) Currency currency,

            @Schema(nullable = true) @Size(max = 500, message = "{validation.size}")
            String note,

            /** 编辑时必填：读取时的版本号（乐观锁）；新建时为空 */
            @Schema(nullable = true) Long version) {}
}
