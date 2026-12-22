package com.sorark.pms.invoice;

import com.sorark.pms.order.OrderDtos.CodeName;
import com.sorark.pms.order.OrderUnit;
import com.sorark.raku.system.approval.ApprovalStatus;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Currency;
import java.util.List;
import java.util.UUID;

/** 請求書接口的请求 / 响应，字段与前端 types/invoice.ts 对齐。対象月は yyyy-MM。 */
public final class InvoiceDtos {

    private InvoiceDtos() {}

    /** 対象月の形式 */
    static final String MONTH = "\\d{4}-(0[1-9]|1[0-2])";

    /** 受注の表示（番号・件名） */
    public record OrderRef(String number, String title) {}

    /** 宛名：確定後は確定時の内容、下書きは取引先・担当者の現在の内容 */
    public record BillTo(
            String name,
            @Schema(nullable = true) String postalCode,
            @Schema(nullable = true) String address,
            @Schema(nullable = true) String contact) {}

    /** 税区分ごとの合計（インボイスの記載事項）：対象額（税抜）と消費税額 */
    public record TaxSummary(TaxCategory taxCategory, int rate, BigDecimal base, BigDecimal tax) {}

    public record InvoiceLineResponse(
            UUID id,
            @Schema(nullable = true) UUID orderLineId,
            String item,
            OrderUnit unit,
            BigDecimal unitPrice,
            BigDecimal quantity,
            BigDecimal amount,
            TaxCategory taxCategory,
            @Schema(nullable = true) BigDecimal workHours,
            @Schema(nullable = true) BigDecimal lowerHours,
            @Schema(nullable = true) BigDecimal upperHours,
            @Schema(nullable = true) BigDecimal excessRate,
            @Schema(nullable = true) BigDecimal deductionRate,
            /** 精算額（超過は正、控除は負） */
            @Schema(nullable = true) BigDecimal settlementAmount,
            @Schema(nullable = true) String note,
            /** 対象月の承認済み作業時間（受注明細の作業表。承認済みの作業がなければ null）。稼働時間・時間数と違えば画面で注意 */
            @Schema(nullable = true) BigDecimal approvedHours) {}

    /** 請求書に消込した入金（入金日順）。入金済み額 = 消込額 + 手数料 */
    public record InvoicePaymentResponse(UUID paymentId, LocalDate paymentDate, BigDecimal amount, BigDecimal fee) {}

    public record InvoiceResponse(
            UUID id,
            /** 請求番号（S2026-0001）。下書きは null */
            @Schema(nullable = true) String number,
            UUID partnerId,
            @Schema(nullable = true) CodeName partner,
            @Schema(nullable = true) UUID contactId,
            @Schema(nullable = true) UUID orderId,
            @Schema(nullable = true) OrderRef order,
            /** 先方注文番号（受注から） */
            @Schema(nullable = true) String customerOrderNo,
            String title,
            /** 対象月 yyyy-MM */
            String billingMonth,
            LocalDate invoiceDate,
            LocalDate dueDate,
            InvoiceStatus status,
            Currency currency,
            /** 小計（税抜） */
            BigDecimal subtotal,
            BigDecimal tax,
            /** 合計（税込） */
            BigDecimal total,
            List<TaxSummary> taxes,
            List<InvoiceLineResponse> lines,
            BillTo billTo,
            @Schema(nullable = true) String note,
            @Schema(nullable = true) Instant issuedAt,
            @Schema(nullable = true) String issuedByName,
            /** 確定申請（承認中・差し戻し中）。下書きのみ */
            @Schema(nullable = true) IssueApproval approval,
            @Schema(nullable = true) String cancelReason,
            @Schema(nullable = true) Instant cancelledAt,
            @Schema(nullable = true) String cancelledByName,
            /** 入金済み額（消込額 + 振込手数料） */
            BigDecimal paidAmount,
            /** 残高（合計 − 入金済み額） */
            BigDecimal balance,
            /** 入金状況。確定した請求書のみ（下書き・取消は null） */
            @Schema(nullable = true) PaymentStatus paymentStatus,
            /** 支払期限を過ぎて残高がある（確定した請求書のみ） */
            boolean overdue,
            List<InvoicePaymentResponse> payments,
            /** 最後の送付日（送信に失敗・取消したメールを除く）。未送付は null */
            @Schema(nullable = true) LocalDate deliveredOn,
            long version,
            Instant createdAt,
            @Schema(nullable = true) String createdByName,
            Instant updatedAt,
            @Schema(nullable = true) String updatedByName) {}

    /**
     * 請求明細の新建 / 编辑。规则与前端 invoiceLineSchema 一致。id は既存の明細を編集するとき。
     * orderLineId は請求書の受注の明細のみ（Service で検査）、稼働時間は受注明細が上下割のときだけ使う
     */
    public record InvoiceLineRequest(
            @Schema(nullable = true) UUID id,
            @Schema(nullable = true) UUID orderLineId,

            @NotBlank(message = "{validation.required}") @Size(max = 100, message = "{validation.size}")
            String item,

            @NotNull(message = "{validation.required}") OrderUnit unit,

            @NotNull(message = "{validation.required}")
            @DecimalMin(value = "0", message = "{validation.range}")
            @Digits(integer = 13, fraction = 2, message = "{validation.amount}")
            BigDecimal unitPrice,

            /** 0 以上（時間の実績など確定前に入力するものは 0 のまま下書きにできる）、小数 2 位まで */
            @NotNull(message = "{validation.required}")
            @DecimalMin(value = "0", message = "{validation.range}")
            @Digits(integer = 7, fraction = 2, message = "{validation.quantity}")
            BigDecimal quantity,

            @NotNull(message = "{validation.required}") TaxCategory taxCategory,

            /** 稼働時間（0〜999.99、小数 2 位まで） */
            @Schema(nullable = true)
            @DecimalMin(value = "0", message = "{validation.range}")
            @DecimalMax(value = "999.99", message = "{validation.range}")
            @Digits(integer = 3, fraction = 2, message = "{validation.workHours}")
            BigDecimal workHours,

            @Schema(nullable = true) @Size(max = 500, message = "{validation.size}")
            String note) {

        InvoiceLineRequest normalized() {
            return new InvoiceLineRequest(
                    id, orderLineId, item.trim(), unit, unitPrice, quantity, taxCategory, workHours, blank(note));
        }
    }

    /**
     * 請求書（下書き）の新建 / 编辑。规则与前端 invoiceFormSchema 一致。
     * 支払期限は省略すると取引先の支払条件から計算。顧客区分・担当者・受注・明細の重複は Service で検査する
     */
    public record InvoiceRequest(
            @NotNull(message = "{validation.required}") UUID partnerId,
            @Schema(nullable = true) UUID contactId,
            @Schema(nullable = true) UUID orderId,

            @NotBlank(message = "{validation.required}") @Size(max = 200, message = "{validation.size}")
            String title,

            /** yyyy-MM */
            @NotBlank(message = "{validation.required}") @Pattern(regexp = MONTH, message = "{validation.month}")
            String billingMonth,

            @NotNull(message = "{validation.required}") LocalDate invoiceDate,
            @Schema(nullable = true) LocalDate dueDate,
            /** 省略時は既定の通貨（受注から作るときは受注の通貨と同じであること） */
            @Schema(nullable = true) Currency currency,

            @NotNull(message = "{error.invoiceLinesRequired}")
            @Size(min = 1, max = 100, message = "{error.invoiceLinesSize}")
            List<@Valid @NotNull InvoiceLineRequest> lines,

            @Schema(nullable = true) @Size(max = 1000, message = "{validation.size}")
            String note,

            @Schema(nullable = true) Long version) {

        InvoiceRequest normalized() {
            return new InvoiceRequest(
                    partnerId,
                    contactId,
                    orderId,
                    title.trim(),
                    billingMonth,
                    invoiceDate,
                    dueDate,
                    currency,
                    lines.stream().map(InvoiceLineRequest::normalized).toList(),
                    blank(note),
                    version);
        }
    }

    /** 進行中の確定申請（申請詳細へのリンク用） */
    public record IssueApproval(UUID id, ApprovalStatus status) {}

    /** 確定申請：請求書と読み取り時の版本号 */
    public record IssueRequest(
            @NotNull(message = "{validation.required}") UUID invoiceId,
            @NotNull(message = "{validation.required}") Long version) {}

    /** 差し戻し後の再申請：申請の版本号（請求書は修正後の最新の内容で申請する） */
    public record IssueResubmitRequest(
            @NotNull(message = "{validation.required}") Long version) {}

    /** 確定申請の内容：承認時に申請時の版本号から変わっていたら確定しない */
    public record IssuePayload(UUID invoiceId, long invoiceVersion) {}

    /** 取消：読み取り時の版本号と理由（営業担当に通知する） */
    public record InvoiceCancelRequest(
            @NotNull(message = "{validation.required}") Long version,

            @NotBlank(message = "{validation.required}") @Size(max = 500, message = "{validation.size}")
            String reason) {}

    /** 受注から一括作成：対象月と受注 */
    public record GenerateRequest(
            @NotBlank(message = "{validation.required}") @Pattern(regexp = MONTH, message = "{validation.month}")
            String month,

            @NotEmpty(message = "{validation.required}") @Size(max = 100, message = "{validation.size}")
            List<@NotNull UUID> orderIds) {}

    /**
     * 受注から一括作成の候補：対象月に受注期間が重なる「受注」状態の受注。
     *
     * @param billableLines 自動で請求できる明細（人月・時間は明細期間が対象月に重なる、一式は期間の終わりが対象月）の数
     * @param invoicedLines そのうち対象月にすでに請求した明細の数（取消した請求書は除く）
     */
    public record CandidateResponse(
            UUID orderId,
            String number,
            String title,
            UUID partnerId,
            @Schema(nullable = true) CodeName partner,
            @Schema(nullable = true) String customerOrderNo,
            @Schema(nullable = true) CodeName owner,
            int billableLines,
            int invoicedLines) {}

    /**
     * 受注の請求状況（税抜）。
     *
     * @param issuedAmount 確定した請求書の小計の合計
     * @param draftAmount 下書きの小計の合計
     * @param remainingAmount 受注金額 − 確定済み（マイナスは受注金額を超えて請求）
     */
    public record OrderBillingResponse(
            Currency currency,
            BigDecimal orderAmount,
            BigDecimal issuedAmount,
            BigDecimal draftAmount,
            BigDecimal remainingAmount,
            boolean over,
            /** 確定した請求書の入金済み額（税込） */
            BigDecimal paidAmount) {}

    /**
     * 列表查询参数。
     *
     * @param keyword 請求番号、件名、顧客名、受注番号
     * @param month 対象月 yyyy-MM
     * @param status draft / issued / cancelled
     * @param payment 入金状況 unpaid / partial / paid / overdue（期限超過で残高あり）/ outstanding（残高あり）。確定した請求書のみ
     * @param sort 形如 billingMonth.desc / invoiceDate.asc / total.desc，默认 billingMonth.desc
     */
    public record InvoiceQuery(
            Integer page,
            Integer pageSize,
            String keyword,
            String month,
            UUID partnerId,
            UUID orderId,
            String status,
            String payment,
            /** AI 条件：ai 视图上的 SQL 条件式（AI 筛选生成；需要 AI 的使用权限，以用户的权限只读执行） */
            String aiWhere,
            String sort) {}

    private static String blank(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }
}
