package com.sorark.pms.leave;

import com.sorark.pms.employee.EmployeeType;
import com.sorark.pms.worktime.WorkCategory;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** 年休管理の請求 / 応答（前端 types/leave.ts）。日数は 0.5 日単位 */
public final class LeaveDtos {

    private LeaveDtos() {}

    /**
     * 年休の状況：granted は今日有効な付与の合計、used はそのうち承認済みの取得で使った日数、remaining = granted − used、
     * pending は未承認の作業表に入っている年休
     */
    public record LeaveBalance(BigDecimal granted, BigDecimal used, BigDecimal remaining, BigDecimal pending) {}

    /** 年休一覧の一行（年休の対象の在籍社員：正社員・契約社員） */
    public record LeaveRow(
            UUID employeeId,
            String employeeCode,
            String employeeName,
            EmployeeType employeeType,
            @Schema(nullable = true) String deptName,
            LocalDate hireDate,
            LeaveBalance balance,
            /** 次の自動付与（退職日より後なら null） */
            @Schema(nullable = true) LocalDate nextGrantDate,
            @Schema(nullable = true) BigDecimal nextGrantDays) {}

    public record LeaveQuery(Integer page, Integer pageSize, UUID deptId, String keyword) {}

    public record LeaveGrantResponse(
            UUID id,
            LocalDate grantDate,
            /** 有効期限（この日から使えない） */
            LocalDate expireDate,
            BigDecimal days,
            /** 承認済みの取得で使った日数 */
            BigDecimal usedDays,
            BigDecimal remainingDays,
            LeaveGrant.Kind kind,
            @Schema(nullable = true) String note,
            /** 期限切れ（今日はもう使えない） */
            boolean expired,
            long version) {}

    /** 年休の取得（作業表の年休・半休） */
    public record LeaveUsage(
            LocalDate date,
            WorkCategory category,
            BigDecimal days,
            /** 作業表が承認済みか（未承認は残日数から引かない） */
            boolean approved,
            /** 作業表の対象月 yyyy-MM */
            String month) {}

    public record LeaveDetail(
            UUID employeeId,
            String employeeCode,
            String employeeName,
            LocalDate hireDate,
            /** 年休の対象か（正社員・契約社員） */
            boolean eligible,
            LeaveBalance balance,
            @Schema(nullable = true) LocalDate nextGrantDate,
            @Schema(nullable = true) BigDecimal nextGrantDays,
            List<LeaveGrantResponse> grants,
            List<LeaveUsage> usages,
            /** 付与を追加・調整できるか（leave:edit） */
            boolean editable) {}

    /** 付与の追加（手動）・調整。自動付与は付与日を変えられない（日数・備考だけ） */
    public record LeaveGrantRequest(
            @NotNull(message = "{validation.required}") LocalDate grantDate,

            @NotNull(message = "{validation.required}")
            @DecimalMin(value = "0.5", message = "{validation.range}")
            @DecimalMax(value = "40", message = "{validation.range}")
            BigDecimal days,

            @Schema(nullable = true) @Size(max = 200, message = "{validation.size}")
            String note,

            /** 编辑时必填：读取时的版本号（乐观锁）；新建时为空 */
            @Schema(nullable = true) Long version) {}
}
