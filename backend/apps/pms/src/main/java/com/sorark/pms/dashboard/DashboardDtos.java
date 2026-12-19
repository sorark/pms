package com.sorark.pms.dashboard;

import com.sorark.pms.worktime.WorkMonthState;
import io.swagger.v3.oas.annotations.media.Schema;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/** ホーム（ダッシュボード）：自分の待ち作業（経営は月度粗利の API を使う） */
public final class DashboardDtos {

    private DashboardDtos() {}

    public record DashboardResponse(
            /** 自分の待ち作業（社員として登録されていなければ null） */
            @Schema(nullable = true) MySummary me) {}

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
}
