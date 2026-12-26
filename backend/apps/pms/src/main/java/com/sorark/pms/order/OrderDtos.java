package com.sorark.pms.order;

import com.sorark.raku.system.approval.ApprovalStatus;
import com.sorark.raku.system.file.FileDtos.FileResponse;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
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

/** 受注接口的请求 / 响应，字段与前端 types/order.ts 对齐。金額はすべて税抜。 */
public final class OrderDtos {

    private OrderDtos() {}

    /** 参照先の表示（コード・名称）。参照先が削除された場合は null */
    public record CodeName(String code, String name) {}

    public record OrderLineResponse(
            /** 明細 ID（編集しても変わらない） */
            UUID id,
            String item,
            @Schema(nullable = true) UUID employeeId,
            @Schema(nullable = true) CodeName employee,
            OrderUnit unit,
            BigDecimal unitPrice,
            BigDecimal quantity,
            /** 単価 × 数量（通貨の小数位で切り捨て） */
            BigDecimal amount,
            @Schema(nullable = true) LocalDate startDate,
            @Schema(nullable = true) LocalDate endDate,
            Settlement settlement,
            @Schema(nullable = true) BigDecimal lowerHours,
            @Schema(nullable = true) BigDecimal upperHours,
            @Schema(nullable = true) BigDecimal excessRate,
            @Schema(nullable = true) BigDecimal deductionRate,
            @Schema(nullable = true) String note) {}

    public record OrderResponse(
            UUID id,
            /** 受注番号（J2026-0001） */
            String number,
            UUID projectId,
            /** 所属プロジェクト（番号・名称） */
            @Schema(nullable = true) CodeName project,
            UUID partnerId,
            @Schema(nullable = true) CodeName partner,
            String title,
            ContractType contractType,
            OrderStatus status,
            @Schema(nullable = true) LocalDate orderDate,
            LocalDate startDate,
            LocalDate endDate,
            UUID deptId,
            @Schema(nullable = true) CodeName dept,
            UUID ownerId,
            @Schema(nullable = true) CodeName owner,
            @Schema(nullable = true) String customerOrderNo,
            Currency currency,
            /** 受注金額（税抜）：明細金額の合計 */
            BigDecimal amount,
            List<OrderLineResponse> lines,
            /** 添付（参照できるファイルのみ） */
            List<FileResponse> files,
            @Schema(nullable = true) String note,
            /** 進行中（承認待ち・差し戻し）の承認申請 */
            @Schema(nullable = true) OrderApproval approval,
            long version,
            Instant createdAt,
            @Schema(nullable = true) String createdByName,
            Instant updatedAt,
            @Schema(nullable = true) String updatedByName) {}

    /** 進行中の承認申請 */
    public record OrderApproval(UUID id, ApprovalStatus status) {}

    /** 受注の承認申請：受注と読み取り時の版本号 */
    public record OrderSubmitRequest(
            @NotNull(message = "{validation.required}") Long version) {}

    /** 差し戻し後の再申請：申請の版本号（受注は修正後の最新の内容で申請する） */
    public record OrderResubmitRequest(
            @NotNull(message = "{validation.required}") Long version) {}

    /** 承認申請の内容：承認時に申請時の版本号から変わっていたら受注にしない */
    public record OrderPayload(UUID orderId, long orderVersion) {}

    /**
     * 受注明細の新建 / 编辑。规则与前端 orderLineSchema 一致。id は既存の明細を編集するとき（コピーした行・新しい行は空）。
     * 精算条件は単位が人月のときだけ、上下割のときは基準時間と超過・控除単価が必須（Service で検査）
     */
    public record OrderLineRequest(
            @Schema(nullable = true) UUID id,

            @NotBlank(message = "{validation.required}") @Size(max = 100, message = "{validation.size}")
            String item,

            @Schema(nullable = true) UUID employeeId,
            @NotNull(message = "{validation.required}") OrderUnit unit,

            @NotNull(message = "{validation.required}")
            @DecimalMin(value = "0", message = "{validation.range}")
            @Digits(integer = 13, fraction = 2, message = "{validation.amount}")
            BigDecimal unitPrice,

            /** 0 より大きく、小数 2 位まで（0.5 人月など） */
            @NotNull(message = "{validation.required}")
            @DecimalMin(value = "0", inclusive = false, message = "{validation.range}")
            @Digits(integer = 7, fraction = 2, message = "{validation.quantity}")
            BigDecimal quantity,

            @Schema(nullable = true) LocalDate startDate,
            @Schema(nullable = true) LocalDate endDate,
            @NotNull(message = "{validation.required}") Settlement settlement,

            /** 基準時間（0〜999.9、小数 1 位まで） */
            @Schema(nullable = true)
            @DecimalMin(value = "0", message = "{validation.range}")
            @DecimalMax(value = "999.9", message = "{validation.range}")
            @Digits(integer = 3, fraction = 1, message = "{validation.hours}")
            BigDecimal lowerHours,

            @Schema(nullable = true)
            @DecimalMin(value = "0", message = "{validation.range}")
            @DecimalMax(value = "999.9", message = "{validation.range}")
            @Digits(integer = 3, fraction = 1, message = "{validation.hours}")
            BigDecimal upperHours,

            @Schema(nullable = true)
            @DecimalMin(value = "0", message = "{validation.range}")
            @Digits(integer = 13, fraction = 2, message = "{validation.amount}")
            BigDecimal excessRate,

            @Schema(nullable = true)
            @DecimalMin(value = "0", message = "{validation.range}")
            @Digits(integer = 13, fraction = 2, message = "{validation.amount}")
            BigDecimal deductionRate,

            @Schema(nullable = true) @Size(max = 500, message = "{validation.size}")
            String note) {

        OrderLineRequest normalized() {
            var range = settlement == Settlement.RANGE;
            return new OrderLineRequest(
                    id,
                    item.trim(),
                    employeeId,
                    unit,
                    unitPrice,
                    quantity,
                    startDate,
                    endDate,
                    settlement,
                    // 精算なしの明細は基準時間・単価を持たない
                    range ? lowerHours : null,
                    range ? upperHours : null,
                    range ? excessRate : null,
                    range ? deductionRate : null,
                    blank(note));
        }
    }

    /**
     * 受注の新建 / 编辑。规则与前端 orderFormSchema 一致（番号は自動採番、金額は明細から計算するため含まない）。
     * 受注・完了の受注日、期間の前後、顧客区分、明細の期間・精算条件は Service で検査する
     */
    public record OrderRequest(
            /** 所属プロジェクト（必須。社内プロジェクト不可、顧客はプロジェクトの顧客と同じ） */
            @NotNull(message = "{validation.required}") UUID projectId,

            @NotNull(message = "{validation.required}") UUID partnerId,

            @NotBlank(message = "{validation.required}") @Size(max = 200, message = "{validation.size}")
            String title,

            @NotNull(message = "{validation.required}") ContractType contractType,
            @NotNull(message = "{validation.required}") OrderStatus status,
            @Schema(nullable = true) LocalDate orderDate,
            @NotNull(message = "{validation.required}") LocalDate startDate,
            @NotNull(message = "{validation.required}") LocalDate endDate,
            @NotNull(message = "{validation.required}") UUID deptId,
            @NotNull(message = "{validation.required}") UUID ownerId,

            @Schema(nullable = true) @Size(max = 50, message = "{validation.size}")
            String customerOrderNo,

            /** 省略時は既定の通貨 */
            @Schema(nullable = true) Currency currency,

            @NotNull(message = "{error.orderLinesRequired}")
            @Size(min = 1, max = 100, message = "{error.orderLinesSize}")
            List<@Valid @NotNull OrderLineRequest> lines,

            /** 添付のファイル ID（POST /api/files で登録したもの） */
            @Schema(nullable = true) @Size(max = 20, message = "{validation.size}")
            List<@NotNull UUID> files,

            @Schema(nullable = true) @Size(max = 1000, message = "{validation.size}")
            String note,

            /** 编辑时必填：读取时的版本号（乐观锁）；新建时为空 */
            @Schema(nullable = true) Long version) {

        OrderRequest normalized() {
            return new OrderRequest(
                    projectId,
                    partnerId,
                    title.trim(),
                    contractType,
                    status,
                    orderDate,
                    startDate,
                    endDate,
                    deptId,
                    ownerId,
                    blank(customerOrderNo),
                    currency,
                    lines.stream().map(OrderLineRequest::normalized).toList(),
                    files == null ? List.of() : files.stream().distinct().toList(),
                    blank(note),
                    version);
        }
    }

    /**
     * 列表查询参数。
     *
     * @param keyword 受注番号、件名、先方注文番号、顧客名
     * @param status prospect / ordered / completed / lost / cancelled
     * @param contractType quasi_mandate / contract_work / dispatch / other
     * @param from / to 受注期間がこの範囲と重なる受注
     * @param sort 形如 number.desc / startDate.asc / amount.desc，默认 number.desc
     */
    public record OrderQuery(
            Integer page,
            Integer pageSize,
            String keyword,
            UUID projectId,
            UUID partnerId,
            String status,
            String contractType,
            UUID deptId,
            UUID ownerId,
            LocalDate from,
            LocalDate to,
            /** AI 条件：ai 视图上的 SQL 条件式（AI 筛选生成；需要 AI 的使用权限，以用户的权限只读执行） */
            String aiWhere,
            String sort) {}

    private static String blank(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }
}
