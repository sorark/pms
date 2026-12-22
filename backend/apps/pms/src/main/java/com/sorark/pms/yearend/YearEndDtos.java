package com.sorark.pms.yearend;

import com.sorark.pms.employee.EmployeeType;
import com.sorark.raku.system.file.FileDtos.FileResponse;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Currency;
import java.util.List;
import java.util.UUID;

/** 年末調整の申告の DTO */
public final class YearEndDtos {

    private YearEndDtos() {}

    /** 扶養親族の上限 */
    public static final int MAX_DEPENDENTS = 20;

    public record DependentRequest(
            @NotBlank(message = "{validation.required}") @Size(max = 100, message = "{validation.size}")
            String name,

            @Schema(nullable = true) @Size(max = 100, message = "{validation.size}")
            String nameKana,

            @NotNull(message = "{validation.required}") DependentRelation relation,
            @NotNull(message = "{validation.required}") LocalDate birthDate,

            /** 合計所得金額の見積額（省略は 0） */
            @Schema(nullable = true)
            @DecimalMin(value = "0", message = "{validation.range}")
            @Digits(integer = 13, fraction = 2, message = "{validation.amount}")
            BigDecimal income,

            /** 同居（省略は同居） */
            @Schema(nullable = true) Boolean livingTogether,

            @Schema(nullable = true) Disability disability,
            @Schema(nullable = true) Boolean nonResident,

            @Schema(nullable = true) @Size(max = 200, message = "{validation.size}")
            String note) {}

    public record DependentResponse(
            String name,
            @Schema(nullable = true) String nameKana,
            DependentRelation relation,
            LocalDate birthDate,
            BigDecimal income,
            boolean livingTogether,
            Disability disability,
            boolean nonResident,
            @Schema(nullable = true) String note) {}

    /** 申告の保存（配偶者・扶養親族は丸ごと入れ替え）。まだ保存していないときは version を空にする */
    public record YearEndRequest(
            @Schema(nullable = true) Long version,

            /** 本人の障害者区分（なし / 一般 / 特別） */
            @Schema(nullable = true) Disability selfDisability,

            @Schema(nullable = true) WidowStatus widow,
            @Schema(nullable = true) Boolean workingStudent,

            /** 給与以外の所得の見積額（省略は 0） */
            @Schema(nullable = true)
            @DecimalMin(value = "0", message = "{validation.range}")
            @Digits(integer = 13, fraction = 2, message = "{validation.amount}")
            BigDecimal otherIncome,

            /** 一般の生命保険料（新）（省略は 0） */
            @Schema(nullable = true)
            @DecimalMin(value = "0", message = "{validation.range}")
            @Digits(integer = 13, fraction = 2, message = "{validation.amount}")
            BigDecimal lifeNewGeneral,

            /** 一般の生命保険料（旧）（省略は 0） */
            @Schema(nullable = true)
            @DecimalMin(value = "0", message = "{validation.range}")
            @Digits(integer = 13, fraction = 2, message = "{validation.amount}")
            BigDecimal lifeOldGeneral,

            /** 介護医療保険料（省略は 0） */
            @Schema(nullable = true)
            @DecimalMin(value = "0", message = "{validation.range}")
            @Digits(integer = 13, fraction = 2, message = "{validation.amount}")
            BigDecimal lifeCareMedical,

            /** 個人年金保険料（新）（省略は 0） */
            @Schema(nullable = true)
            @DecimalMin(value = "0", message = "{validation.range}")
            @Digits(integer = 13, fraction = 2, message = "{validation.amount}")
            BigDecimal lifeNewPension,

            /** 個人年金保険料（旧）（省略は 0） */
            @Schema(nullable = true)
            @DecimalMin(value = "0", message = "{validation.range}")
            @Digits(integer = 13, fraction = 2, message = "{validation.amount}")
            BigDecimal lifeOldPension,

            /** 地震保険料（省略は 0） */
            @Schema(nullable = true)
            @DecimalMin(value = "0", message = "{validation.range}")
            @Digits(integer = 13, fraction = 2, message = "{validation.amount}")
            BigDecimal earthquake,

            /** 旧長期損害保険料（省略は 0） */
            @Schema(nullable = true)
            @DecimalMin(value = "0", message = "{validation.range}")
            @Digits(integer = 13, fraction = 2, message = "{validation.amount}")
            BigDecimal oldLongTerm,

            /** 本人が支払った社会保険料（省略は 0） */
            @Schema(nullable = true)
            @DecimalMin(value = "0", message = "{validation.range}")
            @Digits(integer = 13, fraction = 2, message = "{validation.amount}")
            BigDecimal socialInsurance,

            /** 小規模企業共済等掛金（省略は 0） */
            @Schema(nullable = true)
            @DecimalMin(value = "0", message = "{validation.range}")
            @Digits(integer = 13, fraction = 2, message = "{validation.amount}")
            BigDecimal smallBusiness,

            /** 前職の支払金額（省略は 0） */
            @Schema(nullable = true)
            @DecimalMin(value = "0", message = "{validation.range}")
            @Digits(integer = 13, fraction = 2, message = "{validation.amount}")
            BigDecimal prevPayment,

            /** 前職の社会保険料（省略は 0） */
            @Schema(nullable = true)
            @DecimalMin(value = "0", message = "{validation.range}")
            @Digits(integer = 13, fraction = 2, message = "{validation.amount}")
            BigDecimal prevSocialInsurance,

            /** 前職の源泉徴収税額（省略は 0） */
            @Schema(nullable = true)
            @DecimalMin(value = "0", message = "{validation.range}")
            @Digits(integer = 13, fraction = 2, message = "{validation.amount}")
            BigDecimal prevTax,

            /** 住宅借入金等特別控除額（省略は 0） */
            @Schema(nullable = true)
            @DecimalMin(value = "0", message = "{validation.range}")
            @Digits(integer = 13, fraction = 2, message = "{validation.amount}")
            BigDecimal housingLoanCredit,

            /** 前職の支払者（年の途中で入社した人） */
            @Schema(nullable = true) @Size(max = 100, message = "{validation.size}")
            String prevCompany,

            @Schema(nullable = true) @Size(max = 500, message = "{validation.size}")
            String note,

            @NotNull(message = "{validation.required}") @Size(max = MAX_DEPENDENTS, message = "{validation.size}")
            List<@Valid DependentRequest> dependents,

            /** 添付のファイル ID（省略時は変えない） */
            @Schema(nullable = true) @Size(max = 20, message = "{validation.size}")
            List<UUID> files) {}

    /**
     * 申告。まだ保存していない年は id が空で、配偶者・扶養親族は前年の申告から引き継ぐ（previousCopied）。
     * status は未提出 / 承認中 / 差し戻し / 確定
     */
    public record YearEndResponse(
            @Schema(nullable = true) UUID id,
            long version,
            UUID employeeId,
            String employeeCode,
            String employeeName,
            int year,
            YearEndState status,
            /** 進行中の申請（承認中・差し戻し）、ない場合は空 */
            @Schema(nullable = true) YearEndApprovalRef approval,
            /** 入力・提出できる（本人または payroll:edit で、未提出か差し戻し） */
            boolean editable,
            /** 確定を差し戻せる（payroll:edit で確定済み） */
            boolean reopenable,
            Currency currency,
            Disability selfDisability,
            WidowStatus widow,
            boolean workingStudent,
            BigDecimal otherIncome,
            BigDecimal lifeNewGeneral,
            BigDecimal lifeOldGeneral,
            BigDecimal lifeCareMedical,
            BigDecimal lifeNewPension,
            BigDecimal lifeOldPension,
            BigDecimal earthquake,
            BigDecimal oldLongTerm,
            BigDecimal socialInsurance,
            BigDecimal smallBusiness,
            BigDecimal prevPayment,
            BigDecimal prevSocialInsurance,
            BigDecimal prevTax,
            BigDecimal housingLoanCredit,
            @Schema(nullable = true) String prevCompany,
            @Schema(nullable = true) String note,
            List<DependentResponse> dependents,
            /** 配偶者・扶養親族を前年の申告から引き継いだ（まだ保存していない） */
            boolean previousCopied,
            List<FileResponse> files,
            @Schema(nullable = true) Instant confirmedAt,
            @Schema(nullable = true) String confirmedByName,
            @Schema(nullable = true) Instant updatedAt,
            @Schema(nullable = true) String updatedByName,
            /** 年税額の計算結果（12 月の給与計算で作る。本人には給与計算の確定後に見せる） */
            @Schema(nullable = true) YearEndResultResponse result,
            /** 源泉徴収票を出せる（その年の給与明細があり、本人は給与計算がすべて確定した後） */
            boolean withholdingSlip) {}

    /**
     * 年税額の計算結果（源泉徴収簿の年末調整欄）。difference は過不足（正は不足＝徴収、負は超過＝還付）。stale は計算後に申告・導入前の給与支払実績が変わった（給与計算の再計算が必要）
     */
    public record YearEndResultResponse(
            UUID runId,
            String runMonth,
            LocalDate payDate,
            boolean runConfirmed,
            boolean stale,

            @Schema(
                    nullable = true,
                    allowableValues = {"salary_over_limit", "taxable_over_limit"})
            String excluded,

            BigDecimal salary,
            BigDecimal salaryIncome,
            BigDecimal incomeAdjustment,
            BigDecimal adjustedIncome,
            BigDecimal totalIncome,
            BigDecimal socialInsurance,
            BigDecimal lifeInsurance,
            BigDecimal earthquakeInsurance,
            BigDecimal spouseDeduction,
            BigDecimal specificRelative,
            BigDecimal dependentDeduction,
            BigDecimal disabilityDeduction,
            BigDecimal widowDeduction,
            BigDecimal workingStudentDeduction,
            BigDecimal basicDeduction,
            BigDecimal deductionTotal,
            BigDecimal taxableIncome,
            BigDecimal computedTax,
            BigDecimal housingLoanCredit,
            BigDecimal incomeTax,
            BigDecimal annualTax,
            BigDecimal withheldTax,
            BigDecimal difference) {}

    /** 進行中の申請：id・状態（承認中 / 差し戻し）・版本号（再申請に使う） */
    public record YearEndApprovalRef(UUID id, YearEndState status, long version) {}

    /** 年末調整の一覧（対象年の 12 月 31 日に在籍する正社員・契約社員） */
    public record YearEndRow(
            UUID employeeId,
            String employeeCode,
            String employeeName,
            EmployeeType employeeType,
            @Schema(nullable = true) String deptName,
            @Schema(nullable = true) UUID declarationId,
            YearEndState status,
            /** 配偶者・扶養親族の人数 */
            int dependents,
            /** 年末調整の過不足（計算前は空） */
            @Schema(nullable = true) BigDecimal difference,
            @Schema(nullable = true) Instant updatedAt) {}

    public record YearEndQuery(
            Integer page, Integer pageSize, Integer year, UUID deptId, String status, String keyword) {}

    /** 提出（承認申請）。申告をまだ保存していないときは version を空にする */
    public record YearEndSubmitRequest(
            @Schema(nullable = true) Long version) {}

    /** 差し戻し後の再申請：申請（承認）の version */
    public record YearEndResubmitRequest(
            @NotNull(message = "{validation.required}") Long version) {}

    /** 確定した申告を差し戻す（人事）。理由は本人に通知する */
    public record YearEndReopenRequest(
            @NotNull(message = "{validation.required}") Long version,

            @NotBlank(message = "{validation.required}") @Size(max = 500, message = "{validation.size}")
            String reason) {}

    /** 承認申請の内容 */
    public record YearEndPayload(UUID declarationId, long version) {}
}
