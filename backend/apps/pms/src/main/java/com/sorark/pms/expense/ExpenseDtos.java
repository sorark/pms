package com.sorark.pms.expense;

import com.sorark.raku.system.file.FileDtos.FileResponse;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Currency;
import java.util.List;
import java.util.UUID;

public final class ExpenseDtos {

    private ExpenseDtos() {}

    public record ExpenseLineRequest(
            @NotNull(message = "{validation.required}") LocalDate expenseDate,
            @NotNull(message = "{validation.required}") ExpenseCategory category,

            @NotBlank(message = "{validation.required}") @Size(max = 200, message = "{validation.size}")
            String description,

            @Schema(nullable = true) @Size(max = 100, message = "{validation.size}")
            String payee,

            @NotNull(message = "{validation.required}")
            @DecimalMin(value = "0", inclusive = false, message = "{validation.range}")
            @Digits(integer = 13, fraction = 2, message = "{validation.amount}")
            BigDecimal amount,

            @Schema(nullable = true) @Size(max = 200, message = "{validation.size}")
            String note,

            /** 関連する受注（任意）。関連付けた経費は月度粗利で受注の原価に計上する */
            @Schema(nullable = true) UUID orderId,
            /** 関連するプロジェクト（任意）。受注を指定したときは受注のプロジェクト（省略可、異なると 400） */
            @Schema(nullable = true) UUID projectId) {}

    /** 新規・修正（本人のみ、入力中で承認中でないとき）。新規は version を空に */
    public record ExpenseRequest(
            @Schema(nullable = true) Long version,

            @NotBlank(message = "{validation.required}") @Size(max = 100, message = "{validation.size}")
            String title,

            @Schema(nullable = true) Currency currency,

            @Schema(nullable = true) @Size(max = 500, message = "{validation.size}")
            String note,

            @NotNull(message = "{error.expenseLinesRequired}")
            @Size(min = 1, max = 100, message = "{error.expenseLinesSize}")
            List<@Valid @NotNull ExpenseLineRequest> lines,

            @Schema(nullable = true) @Size(max = 20, message = "{validation.size}")
            List<@NotNull UUID> files) {

        public ExpenseRequest {
            files = files == null ? List.of() : files;
        }
    }

    /**
     * 旅費交通費の明細。交通費は交通手段・出発・到着・片道運賃（amount）・往復が必須、宿泊費は金額が必須、日当は金額不要
     * （旅費規程の定額）
     */
    public record TravelLineRequest(
            @NotNull(message = "{validation.required}") LocalDate lineDate,
            @NotNull(message = "{validation.required}") TravelLineType type,
            @Schema(nullable = true) TransportMode transport,

            @Schema(nullable = true) @Size(max = 100, message = "{validation.size}")
            String fromPlace,

            @Schema(nullable = true) @Size(max = 100, message = "{validation.size}")
            String toPlace,

            @Schema(nullable = true) Boolean roundTrip,

            /** 交通費は片道運賃、宿泊費は金額。日当では使わない */
            @Schema(nullable = true)
            @DecimalMin(value = "0", inclusive = false, message = "{validation.range}")
            @Digits(integer = 13, fraction = 2, message = "{validation.amount}")
            BigDecimal amount,

            @NotBlank(message = "{validation.required}") @Size(max = 200, message = "{validation.size}")
            String purpose,

            @Schema(nullable = true) @Size(max = 200, message = "{validation.size}")
            String note,

            @Schema(nullable = true) UUID orderId,
            @Schema(nullable = true) UUID projectId) {}

    /** 旅費交通費の新規・修正（本人のみ）。month は対象月（yyyy-MM）、新規後は変えられない。通貨は既定の通貨 */
    public record TravelExpenseRequest(
            @Schema(nullable = true) Long version,

            @NotBlank(message = "{validation.required}")
            @Pattern(regexp = "\\d{4}-(0[1-9]|1[0-2])", message = "{validation.month}")
            String month,

            @Schema(nullable = true) @Size(max = 500, message = "{validation.size}")
            String note,

            @NotNull(message = "{error.expenseLinesRequired}")
            @Size(min = 1, max = 200, message = "{error.travelLinesSize}")
            List<@Valid @NotNull TravelLineRequest> lines,

            @Schema(nullable = true) @Size(max = 20, message = "{validation.size}")
            List<@NotNull UUID> files) {

        public TravelExpenseRequest {
            files = files == null ? List.of() : files;
        }
    }

    public record TravelLineResponse(
            LocalDate lineDate,
            TravelLineType type,
            @Schema(nullable = true) TransportMode transport,
            @Schema(nullable = true) String fromPlace,
            @Schema(nullable = true) String toPlace,
            boolean roundTrip,
            /** 入力額（交通費は片道運賃、宿泊費は金額、日当は規程額） */
            BigDecimal unitAmount,
            BigDecimal amount,
            String purpose,
            @Schema(nullable = true) String note,
            @Schema(nullable = true) UUID orderId,
            @Schema(nullable = true) String orderNumber,
            @Schema(nullable = true) String orderTitle,
            @Schema(nullable = true) UUID projectId,
            @Schema(nullable = true) String projectNumber,
            @Schema(nullable = true) String projectName,
            /** 宿泊費が旅費規程の上限を超えている（保存はできる） */
            boolean overLimit) {}

    public record ExpenseLineResponse(
            LocalDate expenseDate,
            ExpenseCategory category,
            String description,
            @Schema(nullable = true) String payee,
            BigDecimal amount,
            @Schema(nullable = true) String note,
            @Schema(nullable = true) UUID orderId,
            /** 受注番号・件名（受注の参照権限がなくても表示できるよう返す） */
            @Schema(nullable = true) String orderNumber,
            @Schema(nullable = true) String orderTitle,
            @Schema(nullable = true) UUID projectId,
            /** プロジェクト番号・名称（プロジェクトの参照権限がなくても表示できるよう返す） */
            @Schema(nullable = true) String projectNumber,
            @Schema(nullable = true) String projectName) {}

    /** 進行中の承認申請（version は再申請に使う申請の版本号） */
    public record ExpenseApproval(UUID id, ExpenseState status, long version) {}

    public record ExpenseResponse(
            UUID id,
            long version,
            String number,
            UUID employeeId,
            String employeeCode,
            String employeeName,
            @Schema(nullable = true) String deptName,
            ExpenseKind kind,
            /** 旅費交通費の対象月（yyyy-MM） */
            @Schema(nullable = true) String month,
            String title,
            Currency currency,
            BigDecimal totalAmount,
            ExpenseState status,
            @Schema(nullable = true) ExpenseApproval approval,
            @Schema(nullable = true) String note,
            /** 経費精算の明細（旅費交通費は空） */
            List<ExpenseLineResponse> lines,
            /** 旅費交通費の明細（経費精算は空） */
            List<TravelLineResponse> travelLines,
            List<FileResponse> files,
            /** 利用日の範囲（明細の最小・最大） */
            LocalDate firstDate,
            LocalDate lastDate,
            /** 閲覧しているユーザーが修正・削除・申請できるか（本人、入力中で承認中でない） */
            boolean editable,
            /** 経理が確認・差し戻しできるか（expense:pay、承認済み） */
            boolean confirmable,
            /** 支払日（支払済みのとき） */
            @Schema(nullable = true) LocalDate paidOn,
            @Schema(nullable = true) Instant approvedAt,
            @Schema(nullable = true) String approvedByName,
            @Schema(nullable = true) Instant confirmedAt,
            @Schema(nullable = true) String confirmedByName,
            @Schema(nullable = true) Instant paidAt,
            @Schema(nullable = true) String paidByName,
            Instant createdAt,
            @Schema(nullable = true) String createdByName,
            Instant updatedAt,
            @Schema(nullable = true) String updatedByName) {}

    /**
     * 一覧の条件。参照権限（expense:view・expense:approve・expense:pay）がない人は自分の分だけ。mine=true で権限があっても
     * 自分の分だけ。deptId は申請者の部署（下位部署を含む）。paidOn は支払日（全銀データの対象を選ぶとき）。kind は
     * expense / travel（省略は両方）。
     * sort は number / totalAmount / paidOn / updatedAt
     */
    public record ExpenseQuery(
            Integer page,
            Integer pageSize,
            String sort,
            String keyword,
            UUID employeeId,
            UUID deptId,
            String status,
            Boolean mine,
            LocalDate paidOn,
            String kind) {}

    /** 申請・確認：読み込んだときの version */
    public record ExpenseVersionRequest(
            @NotNull(message = "{validation.required}") Long version) {}

    /** 差し戻し後の再申請：申請（承認）の version */
    public record ExpenseResubmitRequest(
            @NotNull(message = "{validation.required}") Long version) {}

    /** 経理の差し戻し（承認済みを入力中に戻す）。理由は本人に通知する */
    public record ExpenseReturnRequest(
            @NotNull(message = "{validation.required}") Long version,

            @NotBlank(message = "{validation.required}") @Size(max = 500, message = "{validation.size}")
            String reason) {}

    /** 支払の登録（経理確認済みの経費をまとめて支払済みにする）。支払日は全銀データの取組日 */
    public record ExpensePayRequest(
            @NotNull(message = "{validation.required}") @Size(min = 1, max = 1000, message = "{validation.size}")
            List<@NotNull UUID> ids,

            @NotNull(message = "{validation.required}") LocalDate paidOn) {}

    /** 支払の登録結果：件数 */
    public record ExpensePayResponse(int count) {}

    /** 承認申請の内容：経費精算と申請時の版本号 */
    public record ExpensePayload(UUID claimId, long version) {}
}
