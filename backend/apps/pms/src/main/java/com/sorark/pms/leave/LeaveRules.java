package com.sorark.pms.leave;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** 年休の規則：労基法の付与日数（通常の労働者）と、取得を古い付与から充当する計算 */
final class LeaveRules {

    private LeaveRules() {}

    /** 勤続 0.5 年・1.5 年・2.5 年…の付与日数（6.5 年以降は 20 日） */
    private static final int[] DAYS = {10, 11, 12, 14, 16, 18, 20};

    record AutoGrant(LocalDate date, BigDecimal days) {}

    /** 入社日から until までの自動付与（入社 6 か月後から 1 年ごと） */
    static List<AutoGrant> autoGrants(LocalDate hireDate, LocalDate until) {
        var result = new ArrayList<AutoGrant>();
        for (int n = 0; ; n++) {
            var date = hireDate.plusMonths(6 + 12L * n);
            if (date.isAfter(until)) return result;
            result.add(new AutoGrant(date, BigDecimal.valueOf(DAYS[Math.min(n, DAYS.length - 1)])));
        }
    }

    /** 次の自動付与（until より後の最初のもの） */
    static AutoGrant nextAutoGrant(LocalDate hireDate, LocalDate after) {
        for (int n = 0; ; n++) {
            var date = hireDate.plusMonths(6 + 12L * n);
            if (date.isAfter(after)) return new AutoGrant(date, BigDecimal.valueOf(DAYS[Math.min(n, DAYS.length - 1)]));
        }
    }

    /** 年休の取得（年休 1・半休 0.5）。key は呼び出し側の識別子（作業表の明細の位置など） */
    record Use(LocalDate date, BigDecimal days, boolean approved, Object key) {}

    /** 充当の結果：付与ごとの使用日数と、足りなかった取得 */
    record Allocation(Map<UUID, BigDecimal> used, List<Use> shortages) {

        BigDecimal used(UUID grantId) {
            return used.getOrDefault(grantId, BigDecimal.ZERO);
        }
    }

    /** 取得を日付順に、その日に有効な付与の古い順に充当する（一つの取得が複数の付与にまたがってもよい） */
    static Allocation allocate(Collection<LeaveGrant> grants, Collection<Use> uses) {
        var sorted = grants.stream()
                .sorted((a, b) -> a.getGrantDate().compareTo(b.getGrantDate()))
                .toList();
        var used = new HashMap<UUID, BigDecimal>();
        var shortages = new ArrayList<Use>();
        uses.stream().sorted((a, b) -> a.date().compareTo(b.date())).forEach(u -> {
            var need = u.days();
            for (var g : sorted) {
                if (need.signum() <= 0) break;
                if (!g.validOn(u.date())) continue;
                var left = g.getDays().subtract(used.getOrDefault(g.getId(), BigDecimal.ZERO));
                if (left.signum() <= 0) continue;
                var take = left.min(need);
                used.merge(g.getId(), take, BigDecimal::add);
                need = need.subtract(take);
            }
            if (need.signum() > 0) shortages.add(u);
        });
        return new Allocation(used, shortages);
    }
}
