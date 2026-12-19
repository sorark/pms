package com.sorark.pms.dashboard;

import com.sorark.pms.dashboard.DashboardDtos.DashboardResponse;
import com.sorark.pms.dashboard.DashboardDtos.ExpenseCounts;
import com.sorark.pms.dashboard.DashboardDtos.LeaveSummary;
import com.sorark.pms.dashboard.DashboardDtos.MySummary;
import com.sorark.pms.dashboard.DashboardDtos.MyWorkMonth;
import com.sorark.pms.employee.EmployeeRepository;
import com.sorark.pms.expense.ExpenseDtos.ExpenseQuery;
import com.sorark.pms.expense.ExpenseDtos.ExpenseResponse;
import com.sorark.pms.expense.ExpenseService;
import com.sorark.pms.expense.ExpenseState;
import com.sorark.pms.leave.LeaveService;
import com.sorark.pms.worktime.WorkMonthState;
import com.sorark.pms.worktime.WorkTimeService;
import com.sorark.raku.system.RakuSystemProperties;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * ホーム（ダッシュボード）：自分の待ち作業（作業時間・経費・年休）。経営（月度粗利）は月度粗利の API を使う。
 * 数字は後台で集計し、明細は各画面で見る
 */
@Service
@Transactional(readOnly = true)
public class DashboardService {

    /** 年休の期限が近い：90 日以内 */
    static final int LEAVE_EXPIRING_DAYS = 90;

    private final EmployeeRepository employees;
    private final WorkTimeService worktime;
    private final ExpenseService expenses;
    private final LeaveService leaves;
    private final RakuSystemProperties system;
    private final Clock clock;

    public DashboardService(
            EmployeeRepository employees,
            WorkTimeService worktime,
            ExpenseService expenses,
            LeaveService leaves,
            RakuSystemProperties system,
            Clock clock) {
        this.employees = employees;
        this.worktime = worktime;
        this.expenses = expenses;
        this.leaves = leaves;
        this.system = system;
        this.clock = clock;
    }

    public DashboardResponse get() {
        var today = LocalDate.now(clock.withZone(system.zone()));
        return new DashboardResponse(me(today));
    }

    private MySummary me(LocalDate today) {
        var userId = currentUserId();
        var employee = userId == null ? null : employees.findByUserId(userId).orElse(null);
        if (employee == null) return null;
        var thisMonth = YearMonth.from(today);
        var months = new ArrayList<MyWorkMonth>();
        var last = worktime.mine(thisMonth.minusMonths(1).toString());
        if (last.status() != WorkMonthState.APPROVED)
            months.add(new MyWorkMonth(last.month(), last.status(), last.totalHours()));
        var current = worktime.mine(thisMonth.toString());
        months.add(new MyWorkMonth(current.month(), current.status(), current.totalHours()));

        var mine = expenses.list(new ExpenseQuery(1, 100, null, null, null, null, null, true, null, null))
                .list();
        LeaveSummary leave = null;
        var detail = leaves.mine();
        if (detail.eligible()) {
            var limit = today.plusDays(LEAVE_EXPIRING_DAYS);
            var soon = detail.grants().stream()
                    .filter(g -> !g.expired()
                            && g.remainingDays().signum() > 0
                            && g.expireDate().isBefore(limit))
                    .toList();
            leave = new LeaveSummary(
                    detail.balance().remaining(),
                    soon.stream().map(g -> g.remainingDays()).reduce(BigDecimal.ZERO, BigDecimal::add),
                    soon.stream()
                            .map(g -> g.expireDate())
                            .min(Comparator.naturalOrder())
                            .orElse(null));
        }
        return new MySummary(
                months,
                new ExpenseCounts(
                        count(mine, ExpenseState.OPEN),
                        count(mine, ExpenseState.RETURNED),
                        count(mine, ExpenseState.PENDING),
                        count(mine, ExpenseState.APPROVED),
                        count(mine, ExpenseState.CONFIRMED)),
                leave);
    }

    private static int count(List<ExpenseResponse> list, ExpenseState state) {
        return (int) list.stream().filter(e -> e.status() == state).count();
    }

    private static UUID currentUserId() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null) return null;
        try {
            return UUID.fromString(auth.getName());
        } catch (IllegalArgumentException e) {
            return null;
        }
    }
}
