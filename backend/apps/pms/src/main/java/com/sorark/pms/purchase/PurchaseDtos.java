package com.sorark.pms.purchase;

import com.sorark.pms.order.ContractType;
import com.sorark.pms.order.OrderDtos.CodeName;
import com.sorark.pms.order.OrderUnit;
import com.sorark.pms.order.Settlement;
import com.sorark.raku.system.approval.ApprovalStatus;
import com.sorark.raku.system.file.FileDtos.FileResponse;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Currency;
import java.util.List;
import java.util.UUID;

/** 発注接口的请求 / 响应，字段与前端 types/purchase.ts 对齐。金額はすべて税抜。 */
public final class PurchaseDtos {

    private PurchaseDtos() {}

    /** 対応する受注明細（表示用） */
    public record SalesLineRef(String item, OrderUnit unit, BigDecimal unitPrice) {}

    public record PurchaseLineResponse(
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
            @Schema(nullable = true) UUID salesLineId,
            /** 対応する受注明細（削除された場合は null） */
            @Schema(nullable = true) SalesLineRef salesLine,
            /** 単価あたりの粗利：受注単価 − 発注単価（単位が同じときだけ） */
            @Schema(nullable = true) BigDecimal margin,
            /** 粗利率（%、小数 1 位）：粗利 ÷ 受注単価 */
            @Schema(nullable = true) BigDecimal marginRate,
            @Schema(nullable = true) String note) {}

    public record PurchaseResponse(
            UUID id,
            /** 発注番号（H2026-0001） */
            String number,
            UUID partnerId,
            @Schema(nullable = true) CodeName partner,
            /** 注文書の宛先（先方担当者） */
            @Schema(nullable = true) UUID contactId,
            @Schema(nullable = true) String contactName,
            @Schema(nullable = true) UUID salesOrderId,
            /** 対応する受注（code は受注番号、name は件名） */
            @Schema(nullable = true) CodeName salesOrder,
            /** プロジェクト（受注があれば受注のプロジェクト。code はプロジェクト番号） */
            @Schema(nullable = true) UUID projectId,
            @Schema(nullable = true) CodeName project,
            String title,
            ContractType contractType,
            PurchaseStatus status,
            @Schema(nullable = true) LocalDate orderDate,
            LocalDate startDate,
            LocalDate endDate,
            UUID deptId,
            @Schema(nullable = true) CodeName dept,
            UUID ownerId,
            @Schema(nullable = true) CodeName owner,
            Currency currency,
            /** 発注金額（税抜）：明細金額の合計 */
            BigDecimal amount,
            List<PurchaseLineResponse> lines,
            /** 添付（参照できるファイルのみ） */
            List<FileResponse> files,
            /** 支払条件：締日・支払月（0 当月 / 1 翌月 …）・支払日（31 は月末） */
            @Schema(nullable = true) Integer closingDay,
            @Schema(nullable = true) Integer paymentMonth,
            @Schema(nullable = true) Integer paymentDay,
            /** 支払条件の警告（下請法・フリーランス法の 60 日）。問題なければ null */
            @Schema(nullable = true) PaymentTermsWarning paymentWarning,
            /** 進行中の承認申請（申請中・差し戻し） */
            @Schema(nullable = true) PurchaseApproval approval,
            /** 承認されて発注済みになった時刻・申請者 */
            @Schema(nullable = true) Instant orderedAt,
            @Schema(nullable = true) String orderedByName,
            /** 最後の送付日（発注済み以降） */
            @Schema(nullable = true) LocalDate deliveredOn,
            @Schema(nullable = true) String note,
            long version,
            Instant createdAt,
            @Schema(nullable = true) String createdByName,
            Instant updatedAt,
            @Schema(nullable = true) String updatedByName) {}

    /** 受注明細ごとの粗利（取消以外の発注の、その明細に対応する発注明細の合計） */
    public record MarginLine(
            UUID salesLineId,
            String item,
            @Schema(nullable = true) CodeName employee,
            BigDecimal salesAmount,
            BigDecimal purchaseAmount,
            BigDecimal grossProfit,
            @Schema(nullable = true) BigDecimal grossProfitRate) {}

    /** 受注の粗利：受注金額 − 発注金額（取消以外の発注の合計、受注明細と対応しない明細も含む） */
    public record MarginResponse(
            UUID salesOrderId,
            Currency currency,
            BigDecimal salesAmount,
            BigDecimal purchaseAmount,
            BigDecimal grossProfit,
            /** 粗利率（%、小数 1 位）。受注金額が 0 のときは null */
            @Schema(nullable = true) BigDecimal grossProfitRate,
            List<MarginLine> lines) {}

    /**
     * 発注明細の新建 / 编辑。规则与前端 purchaseLineSchema 一致（受注明細と同じ + 対応する受注明細）。
     * 精算条件は単位が人月のときだけ、上下割のときは基準時間と超過・控除単価が必須（Service で検査）
     */
    public record PurchaseLineRequest(
            @Schema(nullable = true) UUID id,

            @NotBlank(message = "{validation.required}") @Size(max = 100, message = "{validation.size}")
            String item,

            @Schema(nullable = true) UUID employeeId,
            @NotNull(message = "{validation.required}") OrderUnit unit,

            @NotNull(message = "{validation.required}")
            @DecimalMin(value = "0", message = "{validation.range}")
            @Digits(integer = 13, fraction = 2, message = "{validation.amount}")
            BigDecimal unitPrice,

            @NotNull(message = "{validation.required}")
            @DecimalMin(value = "0", inclusive = false, message = "{validation.range}")
            @Digits(integer = 7, fraction = 2, message = "{validation.quantity}")
            BigDecimal quantity,

            @Schema(nullable = true) LocalDate startDate,
            @Schema(nullable = true) LocalDate endDate,
            @NotNull(message = "{validation.required}") Settlement settlement,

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

            /** 対応する受注明細（発注の受注の明細 ID） */
            @Schema(nullable = true) UUID salesLineId,

            @Schema(nullable = true) @Size(max = 500, message = "{validation.size}")
            String note) {

        PurchaseLineRequest normalized() {
            var range = settlement == Settlement.RANGE;
            return new PurchaseLineRequest(
                    id,
                    item.trim(),
                    employeeId,
                    unit,
                    unitPrice,
                    quantity,
                    startDate,
                    endDate,
                    settlement,
                    range ? lowerHours : null,
                    range ? upperHours : null,
                    range ? excessRate : null,
                    range ? deductionRate : null,
                    salesLineId,
                    blank(note));
        }
    }

    /**
     * 発注の新建 / 编辑。规则与前端 purchaseFormSchema 一致（番号は自動採番、金額は明細から計算するため含まない）。
     * 発注済み・完了の発注日、期間の前後、仕入先区分、受注との通貨・明細の対応は Service で検査する
     */
    public record PurchaseRequest(
            @NotNull(message = "{validation.required}") UUID partnerId,
            /** 注文書の宛先（発注先の先方担当者） */
            @Schema(nullable = true) UUID contactId,
            /** 対応する受注（なければ空） */
            @Schema(nullable = true) UUID salesOrderId,
            /** プロジェクト（受注を指定したときは受注のプロジェクト。受注がなくても指定できる。社内プロジェクトも可） */
            @Schema(nullable = true) UUID projectId,

            @NotBlank(message = "{validation.required}") @Size(max = 200, message = "{validation.size}")
            String title,

            @NotNull(message = "{validation.required}") ContractType contractType,
            /** 新建は下書きのみ。発注済みにするのは承認（下書き → 申請 → 承認） */
            @NotNull(message = "{validation.required}") PurchaseStatus status,
            /**
             * 発注日。下書きのときだけ入力でき、承認するとこの日付で発注済みになる（すでに発注した過去の発注を後から登録するとき）。
             * 空のときは承認日。今日より後は不可。発注済み以降は変更できない（送っても無視）
             */
            @Schema(nullable = true) LocalDate orderDate,
            @NotNull(message = "{validation.required}") LocalDate startDate,
            @NotNull(message = "{validation.required}") LocalDate endDate,
            @NotNull(message = "{validation.required}") UUID deptId,
            @NotNull(message = "{validation.required}") UUID ownerId,

            /** 省略時は既定の通貨 */
            @Schema(nullable = true) Currency currency,

            @NotNull(message = "{error.orderLinesRequired}")
            @Size(min = 1, max = 100, message = "{error.orderLinesSize}")
            List<@Valid @NotNull PurchaseLineRequest> lines,

            @Schema(nullable = true) @Size(max = 20, message = "{validation.size}")
            List<@NotNull UUID> files,

            /** 支払条件（三つとも入力か三つとも空。新建で空のときは発注先の設定） */
            @Schema(nullable = true)
            @Min(value = 1, message = "{validation.range}")
            @Max(value = 31, message = "{validation.range}")
            Integer closingDay,

            @Schema(nullable = true)
            @Min(value = 0, message = "{validation.range}")
            @Max(value = 3, message = "{validation.range}")
            Integer paymentMonth,

            @Schema(nullable = true)
            @Min(value = 1, message = "{validation.range}")
            @Max(value = 31, message = "{validation.range}")
            Integer paymentDay,

            @Schema(nullable = true) @Size(max = 1000, message = "{validation.size}")
            String note,

            /** 编辑时必填：读取时的版本号（乐观锁）；新建时为空 */
            @Schema(nullable = true) Long version) {

        PurchaseRequest normalized() {
            return new PurchaseRequest(
                    partnerId,
                    contactId,
                    salesOrderId,
                    projectId,
                    title.trim(),
                    contractType,
                    status,
                    orderDate,
                    startDate,
                    endDate,
                    deptId,
                    ownerId,
                    currency,
                    lines.stream().map(PurchaseLineRequest::normalized).toList(),
                    files == null ? List.of() : files.stream().distinct().toList(),
                    closingDay,
                    paymentMonth,
                    paymentDay,
                    blank(note),
                    version);
        }
    }

    /** 進行中の承認申請 */
    public record PurchaseApproval(UUID id, ApprovalStatus status) {}

    /** 発注の承認申請：発注と読み取り時の版本号 */
    public record PurchaseSubmitRequest(
            @NotNull(message = "{validation.required}") Long version) {}

    /** 差し戻し後の再申請：申請の版本号（発注は修正後の最新の内容で申請する） */
    public record PurchaseResubmitRequest(
            @NotNull(message = "{validation.required}") Long version) {}

    /** 承認申請の内容：承認時に申請時の版本号から変わっていたら発注済みにしない */
    public record PurchasePayload(UUID purchaseId, long purchaseVersion) {}

    /**
     * 列表查询参数。
     *
     * @param keyword 発注番号、件名、発注先、担当者
     * @param status draft / ordered / completed / cancelled
     * @param from / to 発注期間がこの範囲と重なる発注
     * @param sort 形如 number.desc / startDate.asc / amount.desc，默认 number.desc
     */
    public record PurchaseQuery(
            Integer page,
            Integer pageSize,
            String keyword,
            UUID partnerId,
            UUID salesOrderId,
            UUID projectId,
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
