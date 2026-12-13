package com.sorark.pms.profit;

import io.swagger.v3.oas.annotations.media.Schema;
import java.math.BigDecimal;
import java.util.Currency;
import java.util.List;
import java.util.UUID;

/** 月度粗利（売上 = 確定した請求書の税抜金額、原価 = 確定した仕入の税抜金額、いずれも対象月で集計）。字段与前端 types/profit.ts 对齐。 */
public final class ProfitDtos {

    private ProfitDtos() {}

    /**
     * @param sales 売上（税抜）
     * @param cost 原価（仕入、税抜）
     * @param profit 粗利（売上 − 原価）
     * @param rate 粗利率（%、小数 1 位）。売上が 0 のときは null
     */
    public record ProfitAmounts(
            BigDecimal sales,
            BigDecimal cost,
            BigDecimal profit,
            @Schema(nullable = true) BigDecimal rate) {}

    /**
     * 部署別・受注別の行。
     *
     * @param id 部署 ID / 受注 ID / プロジェクト ID（受注のない請求・仕入は null）
     * @param code 部署コード / 受注番号 / プロジェクト番号
     * @param name 部署名 / 受注の件名 / プロジェクト名
     */
    public record ProfitRow(
            @Schema(nullable = true) UUID id,
            @Schema(nullable = true) String code,
            @Schema(nullable = true) String name,
            Currency currency,
            ProfitAmounts amounts) {}

    /** 月ごとの推移（期間内の全ての月、データのない月は 0） */
    public record ProfitMonth(String month, Currency currency, ProfitAmounts amounts) {}

    public record ProfitTotal(Currency currency, ProfitAmounts amounts) {}

    /**
     * @param from 期間の開始月（yyyy-MM）
     * @param to 期間の終了月（yyyy-MM）
     * @param groupBy dept / order / project
     * @param rows 粗利の多い順
     */
    public record ProfitSummary(
            String from,
            String to,
            String groupBy,
            List<ProfitMonth> months,
            List<ProfitRow> rows,
            List<ProfitTotal> totals) {}

    /**
     * 検索条件（すべて省略可）。
     *
     * @param from 開始月 yyyy-MM（省略時は終了月の 11 か月前）
     * @param to 終了月 yyyy-MM（省略時は今月）
     * @param groupBy dept（既定）/ order / project
     * @param deptId 部署（下位部署を含む）
     * @param projectId プロジェクト（そのプロジェクトの受注の売上・原価だけ）
     */
    public record ProfitQuery(String from, String to, String groupBy, UUID deptId, UUID projectId) {}
}
