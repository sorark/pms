package com.sorark.pms.expense;

import com.sorark.raku.core.money.Money;
import com.sorark.raku.system.user.UserNames;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.YearMonth;
import java.util.Currency;
import java.util.UUID;

public final class TravelRuleDtos {

    private TravelRuleDtos() {}

    static final String MONTH = "\\d{4}-(0[1-9]|1[0-2])";

    /** 旅費規程（endMonth は次の設定の前月、最新は null）。金額は既定の通貨 currency */
    public record TravelRuleResponse(
            UUID id,
            String startMonth,
            @Schema(nullable = true) String endMonth,
            Currency currency,
            @Schema(nullable = true) BigDecimal perDiemDay,
            @Schema(nullable = true) BigDecimal perDiemStay,
            @Schema(nullable = true) BigDecimal lodgingLimit,
            @Schema(nullable = true) String note,
            long version,
            Instant updatedAt,
            @Schema(nullable = true) String updatedByName) {

        static TravelRuleResponse from(TravelRule r, YearMonth end, Currency currency, UserNames.Lookup names) {
            return new TravelRuleResponse(
                    r.getId(),
                    YearMonth.from(r.getStartMonth()).toString(),
                    end == null ? null : end.toString(),
                    currency,
                    scaled(r.getPerDiemDay(), currency),
                    scaled(r.getPerDiemStay(), currency),
                    scaled(r.getLodgingLimit(), currency),
                    r.getNote(),
                    r.getVersion(),
                    r.getUpdatedAt(),
                    names.name(r.getUpdatedBy()));
        }

        private static BigDecimal scaled(BigDecimal v, Currency currency) {
            return v == null ? null : Money.scaled(v, currency);
        }
    }

    /** 新規・修正。日当・上限は空にできる（空の日当は申請できない、空の上限は検査しない） */
    public record TravelRuleRequest(
            @Schema(nullable = true) Long version,

            @NotBlank(message = "{validation.required}") @Pattern(regexp = MONTH, message = "{validation.month}")
            String startMonth,

            @Schema(nullable = true)
            @DecimalMin(value = "0", inclusive = false, message = "{validation.range}")
            @Digits(integer = 13, fraction = 2, message = "{validation.amount}")
            BigDecimal perDiemDay,

            @Schema(nullable = true)
            @DecimalMin(value = "0", inclusive = false, message = "{validation.range}")
            @Digits(integer = 13, fraction = 2, message = "{validation.amount}")
            BigDecimal perDiemStay,

            @Schema(nullable = true)
            @DecimalMin(value = "0", inclusive = false, message = "{validation.range}")
            @Digits(integer = 13, fraction = 2, message = "{validation.amount}")
            BigDecimal lodgingLimit,

            @Schema(nullable = true) @Size(max = 500, message = "{validation.size}")
            String note) {}
}
