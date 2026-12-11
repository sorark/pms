package com.sorark.pms.payable;

import com.sorark.pms.partner.TransferFeeBearer;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Currency;
import java.util.List;
import java.util.UUID;

/** 買掛金残高（仕入先別）の响应，字段与前端 types/payable.ts 对齐。 */
public final class PayableDtos {

    private PayableDtos() {}

    /**
     * 仕入先・通貨ごとの残高（確定した仕入のうち残高があるもの）。
     *
     * @param billCount 残高のある仕入の件数
     * @param balance 残高の合計
     * @param overdue そのうち支払予定日を過ぎた額
     * @param nextDueDate 最も早い支払予定日
     */
    public record PayableRow(
            UUID partnerId,
            String partnerCode,
            String partnerName,
            TransferFeeBearer transferFeeBearer,
            Currency currency,
            int billCount,
            BigDecimal balance,
            BigDecimal overdue,
            LocalDate nextDueDate) {}

    /** 通貨ごとの合計 */
    public record PayableTotal(Currency currency, int billCount, BigDecimal balance, BigDecimal overdue) {}

    /**
     * @param asOf 基準日（今日、業務時区）
     * @param rows 残高の多い順
     * @param totals 通貨ごとの合計
     */
    public record PayableSummary(LocalDate asOf, List<PayableRow> rows, List<PayableTotal> totals) {}
}
