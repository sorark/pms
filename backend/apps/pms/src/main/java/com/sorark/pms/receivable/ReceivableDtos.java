package com.sorark.pms.receivable;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Currency;
import java.util.List;
import java.util.UUID;

/** 売掛金残高（取引先別・年齢別）の响应，字段与前端 types/receivable.ts 对齐。 */
public final class ReceivableDtos {

    private ReceivableDtos() {}

    /**
     * 年齢区分ごとの残高（支払期限からの経過日数）。
     *
     * @param notDue 期限内（支払期限が今日以降）
     * @param overdue30 1〜30 日超過
     * @param overdue60 31〜60 日超過
     * @param overdueOver60 61 日以上超過
     * @param total 合計
     */
    public record Aging(
            BigDecimal notDue,
            BigDecimal overdue30,
            BigDecimal overdue60,
            BigDecimal overdueOver60,
            BigDecimal total) {}

    /** 取引先・通貨ごとの残高 */
    public record ReceivableRow(
            UUID partnerId,
            String partnerCode,
            String partnerName,
            Currency currency,
            /** 残高のある確定した請求書の件数 */
            int invoiceCount,
            /** そのうち最も古い支払期限 */
            LocalDate oldestDueDate,
            Aging aging) {}

    /** 通貨ごとの合計 */
    public record ReceivableTotal(Currency currency, int invoiceCount, Aging aging) {}

    /**
     * @param asOf 基準日（今日、業務時区）
     * @param rows 残高の多い順
     * @param totals 通貨ごとの合計
     */
    public record ReceivableSummary(LocalDate asOf, List<ReceivableRow> rows, List<ReceivableTotal> totals) {}
}
