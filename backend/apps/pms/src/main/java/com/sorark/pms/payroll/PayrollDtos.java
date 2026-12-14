package com.sorark.pms.payroll;

import com.sorark.raku.core.money.Money;
import com.sorark.raku.system.user.UserNames;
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
import java.time.YearMonth;
import java.util.Currency;
import java.util.List;
import java.util.UUID;

/** 給与計算の请求 / 响应，字段与前端 types/payroll.ts 对齐。 */
public final class PayrollDtos {

    private PayrollDtos() {}

    static final String MONTH = "\\d{4}-(0[1-9]|1[0-2])";

    public record PayrollRateResponse(
            UUID id,
            String startMonth,
            @Schema(nullable = true) String endMonth,
            BigDecimal healthRate,
            BigDecimal careRate,
            BigDecimal pensionRate,
            BigDecimal childRate,
            BigDecimal employmentRate,
            BigDecimal monthlyHours,
            BigDecimal overtimePremium,
            BigDecimal holidayPremium,
            @Schema(nullable = true) String note,
            long version,
            Instant updatedAt,
            @Schema(nullable = true) String updatedByName) {

        static PayrollRateResponse from(PayrollRate r, YearMonth end, UserNames.Lookup names) {
            return new PayrollRateResponse(
                    r.getId(),
                    YearMonth.from(r.getStartMonth()).toString(),
                    end == null ? null : end.toString(),
                    r.getHealthRate(),
                    r.getCareRate(),
                    r.getPensionRate(),
                    r.getChildRate(),
                    r.getEmploymentRate(),
                    r.getMonthlyHours(),
                    r.getOvertimePremium(),
                    r.getHolidayPremium(),
                    r.getNote(),
                    r.getVersion(),
                    r.getUpdatedAt(),
                    names.name(r.getUpdatedBy()));
        }
    }

    public record PayrollRateRequest(
            @NotBlank(message = "{validation.required}") @Pattern(regexp = MONTH, message = "{validation.month}")
            String startMonth,

            @NotNull(message = "{validation.required}")
            @DecimalMin(value = "0", message = "{validation.range}")
            @DecimalMax(value = "100", message = "{validation.range}")
            @Digits(integer = 3, fraction = 3, message = "{validation.range}")
            BigDecimal healthRate,

            @NotNull(message = "{validation.required}")
            @DecimalMin(value = "0", message = "{validation.range}")
            @DecimalMax(value = "100", message = "{validation.range}")
            @Digits(integer = 3, fraction = 3, message = "{validation.range}")
            BigDecimal careRate,

            @NotNull(message = "{validation.required}")
            @DecimalMin(value = "0", message = "{validation.range}")
            @DecimalMax(value = "100", message = "{validation.range}")
            @Digits(integer = 3, fraction = 3, message = "{validation.range}")
            BigDecimal pensionRate,

            @NotNull(message = "{validation.required}")
            @DecimalMin(value = "0", message = "{validation.range}")
            @DecimalMax(value = "100", message = "{validation.range}")
            @Digits(integer = 3, fraction = 3, message = "{validation.range}")
            BigDecimal childRate,

            @NotNull(message = "{validation.required}")
            @DecimalMin(value = "0", message = "{validation.range}")
            @DecimalMax(value = "100", message = "{validation.range}")
            @Digits(integer = 3, fraction = 3, message = "{validation.range}")
            BigDecimal employmentRate,

            @NotNull(message = "{validation.required}")
            @DecimalMin(value = "1", message = "{validation.range}")
            @DecimalMax(value = "744", message = "{validation.range}")
            @Digits(integer = 3, fraction = 2, message = "{validation.range}")
            BigDecimal monthlyHours,

            @NotNull(message = "{validation.required}")
            @DecimalMin(value = "1", message = "{validation.range}")
            @DecimalMax(value = "9", message = "{validation.range}")
            @Digits(integer = 1, fraction = 2, message = "{validation.range}")
            BigDecimal overtimePremium,

            @NotNull(message = "{validation.required}")
            @DecimalMin(value = "1", message = "{validation.range}")
            @DecimalMax(value = "9", message = "{validation.range}")
            @Digits(integer = 1, fraction = 2, message = "{validation.range}")
            BigDecimal holidayPremium,

            @Schema(nullable = true) @Size(max = 500, message = "{validation.size}")
            String note,

            @Schema(nullable = true) Long version) {}

    public record TaxTableResponse(
            int year, int rowCount, @Schema(nullable = true) String note, Instant importedAt) {}

    public record TaxTableImportResult(int year, int rowCount) {}

    public record PayrollRunCreateRequest(
            @NotBlank(message = "{validation.required}") @Pattern(regexp = MONTH, message = "{validation.month}")
            String month,
            /** 支給日（省略時は翌月 25 日、休日なら前の営業日） */
            @Schema(nullable = true) LocalDate payDate,

            @Schema(nullable = true) @Size(max = 500, message = "{validation.size}")
            String note) {}

    public record PayrollRunUpdateRequest(
            @NotNull(message = "{validation.required}") LocalDate payDate,

            @Schema(nullable = true) @Size(max = 500, message = "{validation.size}")
            String note,

            @NotNull(message = "{validation.required}") Long version) {}

    /** 再計算・確定・差し戻しの请求（読み取り時の版本号） */
    public record PayrollActionRequest(
            @NotNull(message = "{validation.required}") Long version) {}

    public record PayrollRunResponse(
            UUID id,
            /** 勤務月（yyyy-MM） */
            String month,
            LocalDate payDate,
            PayrollRun.Status status,
            int headcount,
            /** 合計（通貨が混在するときは null） */
            @Schema(nullable = true) BigDecimal gross,
            @Schema(nullable = true) BigDecimal deductions,
            @Schema(nullable = true) BigDecimal net,
            @Schema(nullable = true) Currency currency,
            /** 警告のある明細の件数 */
            int warningCount,
            @Schema(nullable = true) Instant confirmedAt,
            @Schema(nullable = true) String confirmedByName,
            @Schema(nullable = true) String note,
            long version,
            Instant createdAt,
            @Schema(nullable = true) String createdByName,
            Instant updatedAt,
            @Schema(nullable = true) String updatedByName) {

        static PayrollRunResponse from(PayrollRun r, List<Payslip> slips, UserNames.Lookup names) {
            var currencies = slips.stream().map(Payslip::getCurrency).distinct().toList();
            var single = currencies.size() == 1 ? currencies.getFirst() : null;
            BigDecimal gross = null;
            BigDecimal deductions = null;
            BigDecimal net = null;
            if (single != null) {
                gross = Money.scaled(sum(slips.stream().map(Payslip::getGross).toList()), single);
                deductions = Money.scaled(
                        sum(slips.stream().map(Payslip::getDeductions).toList()), single);
                net = Money.scaled(sum(slips.stream().map(Payslip::getNet).toList()), single);
            }
            return new PayrollRunResponse(
                    r.getId(),
                    YearMonth.from(r.getMonth()).toString(),
                    r.getPayDate(),
                    r.getStatus(),
                    slips.size(),
                    gross,
                    deductions,
                    net,
                    single,
                    (int) slips.stream().filter(s -> !s.getWarnings().isEmpty()).count(),
                    r.getConfirmedAt(),
                    names.name(r.getConfirmedBy()),
                    r.getNote(),
                    r.getVersion(),
                    r.getCreatedAt(),
                    names.name(r.getCreatedBy()),
                    r.getUpdatedAt(),
                    names.name(r.getUpdatedBy()));
        }

        private static BigDecimal sum(List<BigDecimal> values) {
            return values.stream().reduce(BigDecimal.ZERO, BigDecimal::add);
        }
    }

    /** 給与計算の対象なのに給与設定がない社員 */
    public record MissingEmployee(UUID employeeId, String code, String name) {}

    public record PayslipSummary(
            UUID id,
            UUID employeeId,
            String code,
            String name,
            @Schema(nullable = true) UUID deptId,
            BigDecimal gross,
            BigDecimal deductions,
            BigDecimal net,
            Currency currency,
            List<String> warnings,
            boolean adjusted) {}

    public record PayrollRunDetail(
            PayrollRunResponse run, List<PayslipSummary> payslips, List<MissingEmployee> missing) {}

    /** 明細行（请求与响应共用）。code は計算の種類、人事が追加する行は OTHER */
    public record PayslipLineItem(
            @NotNull(message = "{validation.required}") PayslipLine.Kind kind,

            @NotBlank(message = "{validation.required}") @Size(max = 30, message = "{validation.size}")
            String code,

            @NotBlank(message = "{validation.required}") @Size(max = 50, message = "{validation.size}")
            String name,

            @NotNull(message = "{validation.required}")
            @Digits(integer = 13, fraction = 2, message = "{validation.amount}")
            BigDecimal amount,

            @NotNull(message = "{validation.required}") Boolean taxable) {}

    public record PayslipResponse(
            UUID id,
            UUID runId,
            String month,
            LocalDate payDate,
            PayrollRun.Status runStatus,
            UUID employeeId,
            String code,
            String name,
            Currency currency,
            BigDecimal workHours,
            BigDecimal overtimeHours,
            BigDecimal holidayHours,
            BigDecimal absenceDays,
            int scheduledDays,
            BigDecimal hourlyUnit,
            BigDecimal gross,
            BigDecimal taxable,
            BigDecimal deductions,
            BigDecimal net,
            List<String> warnings,
            boolean adjusted,
            List<PayslipLineItem> lines,
            long version,
            Instant updatedAt,
            @Schema(nullable = true) String updatedByName) {}

    /** 本人の給与明細（確定した給与計算のもの）の一覧の行 */
    public record MyPayslipRow(
            UUID id,
            /** 勤務月（yyyy-MM） */
            String month,
            LocalDate payDate,
            Currency currency,
            BigDecimal gross,
            BigDecimal deductions,
            BigDecimal net) {}

    public record PayslipUpdateRequest(
            @NotNull(message = "{validation.required}") @Size(max = 50, message = "{validation.size}")
            List<@Valid PayslipLineItem> lines,

            @NotNull(message = "{validation.required}") Long version) {}
}
