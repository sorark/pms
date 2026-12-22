package com.sorark.pms.salary;

import com.sorark.pms.employee.EmployeeType;
import com.sorark.raku.core.money.Money;
import com.sorark.raku.system.user.UserNames;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.YearMonth;
import java.util.Currency;
import java.util.List;
import java.util.UUID;

/** 給与マスタ・住民税の请求 / 响应，字段与前端 types/salary.ts 对齐。 */
public final class SalaryDtos {

    private SalaryDtos() {}

    static final String MONTH = "\\d{4}-(0[1-9]|1[0-2])";

    /** 手当（请求与响应共用） */
    public record AllowanceItem(
            @NotBlank(message = "{validation.required}") @Size(max = 50, message = "{validation.size}")
            String name,

            @NotNull(message = "{validation.required}")
            @DecimalMin(value = "0", message = "{validation.range}")
            @Digits(integer = 13, fraction = 2, message = "{validation.amount}")
            BigDecimal amount,

            /** 課税（通勤手当などは非課税） */
            @NotNull(message = "{validation.required}") Boolean taxable,

            /** 割増賃金の基礎に含める（家族手当・通勤手当・住宅手当などは除外できる） */
            @NotNull(message = "{validation.required}") Boolean overtimeBase) {}

    public record SalaryResponse(
            UUID id,
            UUID employeeId,
            /** 適用開始月（yyyy-MM） */
            String startMonth,
            /** 適用終了月（次の設定の前月、yyyy-MM。最新は null） */
            @Schema(nullable = true) String endMonth,
            BigDecimal baseSalary,
            Currency currency,
            List<AllowanceItem> allowances,
            /** 手当の合計 */
            BigDecimal allowanceTotal,
            /** 月額合計 = 基本給 + 手当 + 固定残業代 */
            BigDecimal monthlyTotal,
            @Schema(nullable = true) BigDecimal includedHours,
            @Schema(nullable = true) BigDecimal fixedOvertimePay,
            /** 管理監督者：残業代・休日出勤の割増なし */
            boolean managerial,
            boolean socialInsurance,
            @Schema(nullable = true) BigDecimal healthStandard,
            @Schema(nullable = true) BigDecimal pensionStandard,
            boolean employmentInsurance,
            TaxColumn taxColumn,
            int dependents,
            @Schema(nullable = true) String note,
            long version,
            Instant updatedAt,
            @Schema(nullable = true) String updatedByName) {

        static SalaryResponse from(EmployeeSalary s, YearMonth end, UserNames.Lookup names) {
            var c = s.getCurrency();
            var allowances = s.getAllowances().stream()
                    .map(a -> new AllowanceItem(a.name(), Money.scaled(a.amount(), c), a.taxable(), a.overtimeBase()))
                    .toList();
            var allowanceTotal = SalaryService.allowanceTotal(s);
            return new SalaryResponse(
                    s.getId(),
                    s.getEmployeeId(),
                    YearMonth.from(s.getStartMonth()).toString(),
                    end == null ? null : end.toString(),
                    Money.scaled(s.getBaseSalary(), c),
                    c,
                    allowances,
                    Money.scaled(allowanceTotal, c),
                    Money.scaled(SalaryService.monthlyTotal(s), c),
                    s.getIncludedHours(),
                    s.getFixedOvertimePay() == null ? null : Money.scaled(s.getFixedOvertimePay(), c),
                    s.isManagerial(),
                    s.isSocialInsurance(),
                    s.getHealthStandard() == null ? null : Money.scaled(s.getHealthStandard(), c),
                    s.getPensionStandard() == null ? null : Money.scaled(s.getPensionStandard(), c),
                    s.isEmploymentInsurance(),
                    s.getTaxColumn(),
                    s.getDependents(),
                    s.getNote(),
                    s.getVersion(),
                    s.getUpdatedAt(),
                    names.name(s.getUpdatedBy()));
        }
    }

    public record SalaryRequest(
            @NotBlank(message = "{validation.required}") @Pattern(regexp = MONTH, message = "{validation.month}")
            String startMonth,

            @NotNull(message = "{validation.required}")
            @DecimalMin(value = "0", message = "{validation.range}")
            @Digits(integer = 13, fraction = 2, message = "{validation.amount}")
            BigDecimal baseSalary,

            @Schema(nullable = true) Currency currency,

            @NotNull(message = "{validation.required}") @Size(max = 20, message = "{validation.size}")
            List<@Valid AllowanceItem> allowances,

            /** 固定残業に含まれる月の総作業時間（固定残業代と両方指定するか両方空） */
            @Schema(nullable = true)
            @DecimalMin(value = "1", message = "{validation.range}")
            @DecimalMax(value = "744", message = "{validation.range}")
            @Digits(integer = 3, fraction = 2, message = "{validation.range}")
            BigDecimal includedHours,

            @Schema(nullable = true)
            @DecimalMin(value = "0", message = "{validation.range}")
            @Digits(integer = 13, fraction = 2, message = "{validation.amount}")
            BigDecimal fixedOvertimePay,

            /** 管理監督者（省略は false）。固定残業とは併用できない */
            @Schema(nullable = true) Boolean managerial,

            @NotNull(message = "{validation.required}") Boolean socialInsurance,

            /** 社会保険に加入するとき必須 */
            @Schema(nullable = true)
            @DecimalMin(value = "1", message = "{validation.range}")
            @Digits(integer = 13, fraction = 2, message = "{validation.amount}")
            BigDecimal healthStandard,

            @Schema(nullable = true)
            @DecimalMin(value = "1", message = "{validation.range}")
            @Digits(integer = 13, fraction = 2, message = "{validation.amount}")
            BigDecimal pensionStandard,

            @NotNull(message = "{validation.required}") Boolean employmentInsurance,

            @NotNull(message = "{validation.required}") TaxColumn taxColumn,

            @NotNull(message = "{validation.required}")
            @Min(value = 0, message = "{validation.range}")
            @Max(value = 20, message = "{validation.range}")
            Integer dependents,

            @Schema(nullable = true) @Size(max = 500, message = "{validation.size}")
            String note,

            /** 编辑时必填：读取时的版本号（乐观锁）；新建时为空 */
            @Schema(nullable = true) Long version) {}

    public record ResidentTaxResponse(
            UUID id,
            UUID employeeId,
            /** 年度（その年の 6 月〜翌年 5 月） */
            int fiscalYear,
            BigDecimal juneAmount,
            BigDecimal monthlyAmount,
            /** 年税額 = 6 月分 + 7 月以降の毎月分 × 11 */
            BigDecimal annualAmount,
            Currency currency,
            @Schema(nullable = true) String note,
            long version,
            Instant updatedAt,
            @Schema(nullable = true) String updatedByName) {

        static ResidentTaxResponse from(ResidentTax t, UserNames.Lookup names) {
            var c = t.getCurrency();
            var annual = t.getJuneAmount().add(t.getMonthlyAmount().multiply(BigDecimal.valueOf(11)));
            return new ResidentTaxResponse(
                    t.getId(),
                    t.getEmployeeId(),
                    t.getFiscalYear(),
                    Money.scaled(t.getJuneAmount(), c),
                    Money.scaled(t.getMonthlyAmount(), c),
                    Money.scaled(annual, c),
                    c,
                    t.getNote(),
                    t.getVersion(),
                    t.getUpdatedAt(),
                    names.name(t.getUpdatedBy()));
        }
    }

    public record ResidentTaxRequest(
            @NotNull(message = "{validation.required}")
            @Min(value = 2000, message = "{validation.range}")
            @Max(value = 2100, message = "{validation.range}")
            Integer fiscalYear,

            @NotNull(message = "{validation.required}")
            @DecimalMin(value = "0", message = "{validation.range}")
            @Digits(integer = 13, fraction = 2, message = "{validation.amount}")
            BigDecimal juneAmount,

            @NotNull(message = "{validation.required}")
            @DecimalMin(value = "0", message = "{validation.range}")
            @Digits(integer = 13, fraction = 2, message = "{validation.amount}")
            BigDecimal monthlyAmount,

            @Schema(nullable = true) Currency currency,

            @Schema(nullable = true) @Size(max = 500, message = "{validation.size}")
            String note,

            @Schema(nullable = true) Long version) {}

    /**
     * 給与一覧の条件
     *
     * @param month 対象月（yyyy-MM、省略時は今月）。その月に在籍している正社員・契約社員と、その月に適用される設定
     * @param deptId 部署（下位部署を含む）
     */
    public record SalaryListQuery(
            Integer page, Integer pageSize, String month, String keyword, UUID deptId, String type) {}

    /** 給与一覧の行（設定がない社員は金額が null） */
    public record SalaryListRow(
            UUID employeeId,
            String code,
            String name,
            EmployeeType type,
            @Schema(nullable = true) UUID deptId,
            @Schema(nullable = true) UUID salaryId,
            @Schema(nullable = true) String startMonth,
            @Schema(nullable = true) BigDecimal baseSalary,
            @Schema(nullable = true) BigDecimal allowanceTotal,
            @Schema(nullable = true) BigDecimal includedHours,
            @Schema(nullable = true) BigDecimal fixedOvertimePay,
            @Schema(nullable = true) BigDecimal monthlyTotal,
            @Schema(nullable = true) BigDecimal healthStandard,
            @Schema(nullable = true) BigDecimal pensionStandard,
            @Schema(nullable = true) TaxColumn taxColumn,
            @Schema(nullable = true) Integer dependents,
            /** その月の住民税（通知書が未登録なら null） */
            @Schema(nullable = true) BigDecimal residentTax,
            @Schema(nullable = true) Currency currency) {}
}
