package com.sorark.pms.costrate;

import com.sorark.raku.core.money.Money;
import com.sorark.raku.system.user.UserNames;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.YearMonth;
import java.util.Currency;
import java.util.UUID;

/** 社員の原価単価の请求 / 响应，字段与前端 types/cost-rate.ts 对齐。 */
public final class CostRateDtos {

    private CostRateDtos() {}

    static final String MONTH = "\\d{4}-(0[1-9]|1[0-2])";

    public record CostRateResponse(
            UUID id,
            UUID employeeId,
            /** 適用開始月（yyyy-MM） */
            String startMonth,
            /** 適用終了月（次の単価の前月、yyyy-MM。最新の単価は null） */
            @Schema(nullable = true) String endMonth,
            BigDecimal hourlyRate,
            Currency currency,
            @Schema(nullable = true) String note,
            long version,
            Instant updatedAt,
            @Schema(nullable = true) String updatedByName) {

        static CostRateResponse from(EmployeeCostRate r, YearMonth end, UserNames.Lookup names) {
            return new CostRateResponse(
                    r.getId(),
                    r.getEmployeeId(),
                    YearMonth.from(r.getStartMonth()).toString(),
                    end == null ? null : end.toString(),
                    Money.scaled(r.getHourlyRate(), r.getCurrency()),
                    r.getCurrency(),
                    r.getNote(),
                    r.getVersion(),
                    r.getUpdatedAt(),
                    names.name(r.getUpdatedBy()));
        }
    }

    public record CostRateRequest(
            @NotBlank(message = "{validation.required}") @Pattern(regexp = MONTH, message = "{validation.month}")
            String startMonth,

            @NotNull(message = "{validation.required}")
            @DecimalMin(value = "0", message = "{validation.range}")
            @Digits(integer = 13, fraction = 2, message = "{validation.amount}")
            BigDecimal hourlyRate,

            @Schema(nullable = true) Currency currency,

            @Schema(nullable = true) @Size(max = 500, message = "{validation.size}")
            String note,

            /** 编辑时必填：读取时的版本号（乐观锁）；新建时为空 */
            @Schema(nullable = true) Long version) {}
}
