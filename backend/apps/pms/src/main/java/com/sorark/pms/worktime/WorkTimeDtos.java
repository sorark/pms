package com.sorark.pms.worktime;

import com.sorark.pms.employee.EmployeeType;
import com.sorark.raku.system.file.FileDtos.FileResponse;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.UUID;

public final class WorkTimeDtos {

    private WorkTimeDtos() {}

    /**
     * 明細一行の入力。時刻・休憩は 15 分単位、作業時間・残業・休日出勤は後台で計算する。
     * 休暇（年休・半休・特別休暇・欠勤）は時刻・休憩なし（送られても無視）、作業の区分は開始・終了が必須
     */
    public record WorkEntryRequest(
            @NotNull(message = "{validation.required}") LocalDate date,
            @NotNull(message = "{validation.required}") WorkCategory category,
            /** 受注明細（区分が order のとき必須。本人が担当要員で、期間内の明細だけ） */
            @Schema(nullable = true) UUID orderLineId,
            /** プロジェクト（区分が internal（社内プロジェクト）・proposal（顧客のプロジェクト）のとき必須） */
            @Schema(nullable = true) UUID projectId,
            @Schema(nullable = true) LocalTime startTime,
            @Schema(nullable = true) LocalTime endTime,

            @Schema(nullable = true)
            @Min(value = 0, message = "{validation.range}")
            @Max(value = 1440, message = "{validation.range}")
            Integer breakMinutes,

            @Schema(nullable = true) @Size(max = 200, message = "{validation.size}")
            String note,

            /** 適用するシフト（シフト表の番号、0 始まり）。省略時は 0 */
            @Schema(nullable = true)
            @Min(value = 0, message = "{validation.range}")
            @Max(value = 2, message = "{validation.range}")
            Integer shift) {}

    /** 休憩時間帯（15 分単位、終了 > 開始） */
    public record WorkBreakRequest(
            @NotNull(message = "{validation.required}") LocalTime start,
            @NotNull(message = "{validation.required}") LocalTime end) {}

    /** シフト（標準作業時間と休憩時間帯 2 つまで、15 分単位）。名称は任意（早番・遅番など） */
    public record WorkShiftRequest(
            @Schema(nullable = true) @Size(max = 20, message = "{validation.size}")
            String name,

            @NotNull(message = "{validation.required}") LocalTime start,
            @NotNull(message = "{validation.required}") LocalTime end,

            @Schema(nullable = true) @Size(max = 2, message = "{validation.size}")
            List<@Valid @NotNull WorkBreakRequest> breaks) {}

    /**
     * 作業表の保存（その月の明細を丸ごと入れ替える）。version は初回保存時は空。
     * シフト表は省略すると今の設定（初回は前月の設定、なければ 9:00〜18:00・休憩 12:00〜13:00）
     */
    public record WorkMonthRequest(
            @Schema(nullable = true) Long version,

            @Schema(nullable = true) @Size(min = 1, max = 3, message = "{validation.size}")
            List<@Valid @NotNull WorkShiftRequest> shifts,

            @NotNull(message = "{validation.required}") @Size(max = 300, message = "{validation.size}")
            List<@Valid WorkEntryRequest> entries,

            /** 添付のファイル ID（作業報告書など）。省略時は添付なし */
            @Schema(nullable = true) @Size(max = 20, message = "{validation.size}")
            List<@NotNull UUID> files) {

        public WorkMonthRequest {
            files = files == null ? List.of() : files;
        }
    }

    public record WorkEntryResponse(
            LocalDate date,
            WorkCategory category,
            @Schema(nullable = true) UUID orderLineId,
            /** 受注番号・明細の品目（区分が order のとき） */
            @Schema(nullable = true) String orderNumber,
            @Schema(nullable = true) String item,
            /** プロジェクト（区分が internal・proposal のとき） */
            @Schema(nullable = true) UUID projectId,
            @Schema(nullable = true) String projectNumber,
            @Schema(nullable = true) String projectName,
            /** 休暇の行は時刻なし */
            @Schema(nullable = true) LocalTime startTime,
            @Schema(nullable = true) LocalTime endTime,
            int breakMinutes,
            BigDecimal hours,
            /** 標準作業時間の外の作業（休日は 0） */
            BigDecimal overtimeHours,
            /** 休日（土日・会社の休日）の作業 */
            BigDecimal holidayHours,
            @Schema(nullable = true) String note,
            /** 適用したシフト（シフト表の番号、0 始まり） */
            int shift) {}

    /** 休憩時間帯 */
    public record WorkBreakResponse(LocalTime start, LocalTime end) {}

    /** シフト */
    public record WorkShiftResponse(
            @Schema(nullable = true) String name, LocalTime start, LocalTime end, List<WorkBreakResponse> breaks) {

        static WorkShiftResponse from(WorkShift s) {
            return new WorkShiftResponse(
                    s.name(),
                    s.start(),
                    s.end(),
                    s.breakList().stream()
                            .map(b -> new WorkBreakResponse(b.start(), b.end()))
                            .toList());
        }
    }

    /** 会社カレンダーの休日（土日以外） */
    public record WorkHoliday(LocalDate date, String name) {}

    /** 年休の残日数（年休の対象者だけ、その月の末日時点）。remaining は末日に有効な付与から末日までの承認済みの取得を引いた日数、pending は末日までの未承認の年休 */
    public record PaidLeaveBalance(BigDecimal remaining, BigDecimal pending) {}

    /** 作業対象に選べる受注明細（本人が担当要員で、期間がその月にかかる受注・完了の明細） */
    public record WorkAssignment(
            UUID orderLineId,
            UUID orderId,
            String orderNumber,
            String orderTitle,
            String partnerName,
            String item,
            LocalDate startDate,
            LocalDate endDate) {}

    /**
     * 社内開発・提案に選べるプロジェクト：提案中・進行中のプロジェクト（社内開発は社内、提案は社内以外）と、
     * その月の明細が指定しているプロジェクト
     */
    public record WorkProject(UUID id, String number, String name, boolean internal) {}

    /** 作業時間一覧の行のプロジェクト別の時間（受注作業は受注のプロジェクト） */
    public record WorkProjectHours(UUID id, String number, String name, BigDecimal hours) {}

    /** 進行中の承認申請（version は再提出に使う申請の版本号） */
    public record WorkApproval(UUID id, WorkMonthState status, long version) {}

    /** 作業表。id が空のときはまだ保存されていない（明細なし） */
    public record WorkMonthResponse(
            @Schema(nullable = true) UUID id,
            long version,
            UUID employeeId,
            String employeeCode,
            String employeeName,
            /** 対象月 yyyy-MM */
            String month,
            WorkMonthState status,
            @Schema(nullable = true) WorkApproval approval,
            BigDecimal totalHours,
            /** 受注作業の時間 */
            BigDecimal orderHours,
            /** 稼働率（受注作業の時間 ÷ 合計時間、%、小数 1 位）。作業がなければ null */
            @Schema(nullable = true) BigDecimal utilization,
            /** 作業した日数 */
            int days,
            /** 勤務（平日の標準作業時間内）・残業（平日の標準作業時間外）・休日出勤の時間。合計 = 勤務 + 残業 + 休日出勤 */
            BigDecimal regularHours,
            BigDecimal overtimeHours,
            BigDecimal holidayHours,
            /** 休暇の日数（半休は 0.5） */
            BigDecimal leaveDays,
            /** シフト表（標準作業時間と休憩時間帯） */
            List<WorkShiftResponse> shifts,
            /** その月の会社の休日（土日以外） */
            List<WorkHoliday> holidays,
            /** 休暇を入力できるか（正社員・契約社員） */
            boolean leaveAllowed,
            /** 年休の残日数（年休の対象者だけ） */
            @Schema(nullable = true) PaidLeaveBalance paidLeave,
            List<WorkEntryResponse> entries,
            /** 添付（作業報告書など） */
            List<FileResponse> files,
            List<WorkAssignment> assignments,
            List<WorkProject> projects,
            /** 閲覧しているユーザーが入力・提出できるか（本人または代理入力の権限、未提出か差し戻し） */
            boolean editable,
            /** 承認済みを差し戻せるか（承認権限） */
            boolean reopenable,
            @Schema(nullable = true) Instant approvedAt,
            @Schema(nullable = true) String approvedByName,
            @Schema(nullable = true) Instant updatedAt,
            @Schema(nullable = true) String updatedByName) {}

    /** 作業時間一覧の一行（社員 × 対象月）。作業表がない社員も未提出として出す */
    public record WorkMonthRow(
            UUID employeeId,
            String employeeCode,
            String employeeName,
            EmployeeType employeeType,
            @Schema(nullable = true) String deptName,
            @Schema(nullable = true) UUID monthId,
            BigDecimal totalHours,
            /** 受注作業の時間 */
            BigDecimal orderHours,
            /** 稼働率（受注作業の時間 ÷ 合計時間、%、小数 1 位）。作業がなければ null */
            @Schema(nullable = true) BigDecimal utilization,
            int days,
            /** 残業・休日出勤の時間、休暇の日数 */
            BigDecimal overtimeHours,
            BigDecimal holidayHours,
            BigDecimal leaveDays,
            /** プロジェクト別の時間（時間の多い順） */
            List<WorkProjectHours> projects,
            WorkMonthState status) {}

    /** 作業時間一覧の条件。month は yyyy-MM（省略時は今月）、deptId は下位部署を含む */
    public record WorkMonthQuery(
            Integer page, Integer pageSize, String month, UUID deptId, String status, String keyword) {}

    /** 提出（承認申請）。作業表をまだ保存していないときは version を空にする */
    public record WorkSubmitRequest(@Schema(nullable = true) Long version) {}

    /** 差し戻し後の再申請：申請（承認）の version */
    public record WorkResubmitRequest(
            @NotNull(message = "{validation.required}") Long version) {}

    /** 承認済みの作業表を差し戻す（承認者）。理由は本人に通知する */
    public record WorkReopenRequest(
            @NotNull(message = "{validation.required}") Long version,

            @NotBlank(message = "{validation.required}") @Size(max = 500, message = "{validation.size}")
            String reason) {}

    /**
     * 未提出者への通知。対象月（yyyy-MM）の未提出・差し戻しの社員に送る。employeeIds を指定するとその社員だけ（一覧で選択した行）、
     * deptId は下位部署を含む
     */
    public record WorkRemindRequest(
            @NotBlank(message = "{validation.required}") String month,
            @Schema(nullable = true) UUID deptId,

            @Schema(nullable = true) @Size(max = 500, message = "{validation.size}")
            List<UUID> employeeIds) {}

    /** 通知した人数 */
    public record WorkRemindResponse(int count) {}

    /** 承認申請の内容：作業表と申請時の版本号 */
    public record WorkMonthPayload(UUID workMonthId, long version) {}
}
