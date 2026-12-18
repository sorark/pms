package com.sorark.pms.dashboard;

import com.sorark.pms.worktime.WorkMonthState;
import io.swagger.v3.oas.annotations.media.Schema;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Currency;
import java.util.List;
import java.util.UUID;

/** ホーム（ダッシュボード）。各部分は権限がなければ null（経営・売掛金は月度粗利・売掛金の API を使う） */
public final class DashboardDtos {

    private DashboardDtos() {}

    public record DashboardResponse(
            /** 自分の待ち作業（社員として登録されていなければ null） */
            @Schema(nullable = true) MySummary me,
            /** 受注（order:view） */
            @Schema(nullable = true) OrderSummary orders,
            /** 請求（invoice:view） */
            @Schema(nullable = true) BillingSummary billing) {}

    /**
     * @param worktime 今月の作業表と、承認されていない前月の作業表
     * @param expenses 終わっていない自分の経費・旅費交通費精算の件数
     * @param leave 年休（対象外は null）
     */
    public record MySummary(
            List<MyWorkMonth> worktime,
            ExpenseCounts expenses,
            @Schema(nullable = true) LeaveSummary leave) {}

    public record MyWorkMonth(String month, WorkMonthState status, BigDecimal totalHours) {}

    /**
     * 状態ごとの件数（未申請・差し戻し・承認中・経理確認待ち・支払待ち）
     */
    public record ExpenseCounts(int open, int returned, int pending, int approved, int confirmed) {}

    /**
     * @param remaining 残日数
     * @param expiring 90 日以内に期限が切れる残日数
     * @param expireDate そのうち最も早い期限
     */
    public record LeaveSummary(
            BigDecimal remaining,
            BigDecimal expiring,
            @Schema(nullable = true) LocalDate expireDate) {}

    /**
     * @param expiring 60 日以内に終わる受注（終了日順、最大 10 件。renewed は同じプロジェクトに次の期間の受注がある）
     * @param expiringCount その総件数
     * @param newThisMonth 今月の受注（受注日が今月、受注・完了）
     * @param prospects 見込みの受注
     */
    public record OrderSummary(
            List<ExpiringOrder> expiring,
            int expiringCount,
            List<CountAmount> newThisMonth,
            List<CountAmount> prospects) {}

    public record ExpiringOrder(
            UUID id, String number, String title, String partnerName, LocalDate endDate, boolean renewed) {}

    /** 通貨ごとの件数と金額（税抜） */
    public record CountAmount(Currency currency, int count, BigDecimal amount) {}

    /**
     * @param unbilled 前月・今月の、請求書を作っていない受注の件数（受注から一括作成の候補のうち、請求していない明細があるもの）
     * @param receivables 売掛金の残高（通貨ごと。overdue は支払期限を過ぎた額）
     */
    public record BillingSummary(List<UnbilledMonth> unbilled, List<ReceivableAmount> receivables) {}

    public record ReceivableAmount(Currency currency, int invoiceCount, BigDecimal total, BigDecimal overdue) {}

    public record UnbilledMonth(String month, int orders) {}
}
