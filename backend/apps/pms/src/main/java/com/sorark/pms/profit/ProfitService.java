package com.sorark.pms.profit;

import com.sorark.pms.dept.DeptService;
import com.sorark.pms.profit.ProfitDtos.ProfitAmounts;
import com.sorark.pms.profit.ProfitDtos.ProfitMonth;
import com.sorark.pms.profit.ProfitDtos.ProfitQuery;
import com.sorark.pms.profit.ProfitDtos.ProfitRow;
import com.sorark.pms.profit.ProfitDtos.ProfitSummary;
import com.sorark.pms.profit.ProfitDtos.ProfitTotal;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.core.money.Currencies;
import com.sorark.raku.core.money.Money;
import com.sorark.raku.system.RakuSystemProperties;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.Currency;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 月度粗利：確定した請求書（売上）と確定した仕入（原価）を対象月で集計する（いずれも税抜）。受注に関連付けた経費精算の明細
 * （経理確認済み・支払済み、税込。税率を持たないため）も利用日の月の原価に加える。
 * 部署は請求書なら受注の部署、仕入なら発注の部署、経費なら明細の受注の部署。受注別では仕入は発注の受注に計上し、受注のないものは
 * 「受注なし」にまとめる。
 * 通貨ごとに集計する（換算しない）。
 */
@Service
@Transactional(readOnly = true)
public class ProfitService {

    /** 一度に集計できる月数 */
    public static final int MAX_MONTHS = 36;

    private final JdbcClient jdbc;
    private final DeptService depts;
    private final Currencies currencies;
    private final RakuSystemProperties system;
    private final Clock clock;

    public ProfitService(
            JdbcClient jdbc, DeptService depts, Currencies currencies, RakuSystemProperties system, Clock clock) {
        this.jdbc = jdbc;
        this.depts = depts;
        this.currencies = currencies;
        this.system = system;
        this.clock = clock;
    }

    private static final Set<String> GROUP_BY = Set.of("dept", "order", "project");

    private record Range(YearMonth from, YearMonth to) {}

    private record Raw(
            String k, UUID id, String code, String name, String currency, BigDecimal sales, BigDecimal cost) {}

    public ProfitSummary summary(ProfitQuery q) {
        var range = range(q);
        var groupBy = q.groupBy() == null || q.groupBy().isBlank() ? "dept" : q.groupBy();
        if (!GROUP_BY.contains(groupBy)) throw ApiException.badRequest("error.badRequest");
        var deptFilter = (q.deptId() == null ? "" : " and dept_id in (:deptIds)")
                + (q.projectId() == null ? "" : " and project_id = :projectId");
        // 原生 SQL は逻辑删除を自動で除かない。受注・発注は請求・仕入があると削除できないので結合側は絞らない
        var base = """
                with lines as (
                    select i.billing_month as month, i.currency, so.dept_id, i.order_id as sales_order_id,
                           so.project_id, i.subtotal as sales, 0::numeric as cost
                    from invoice i left join sales_order so on so.id = i.order_id
                    where i.status = 'ISSUED' and i.deleted_at is null
                      and i.billing_month between :from and :to
                    union all
                    select b.billing_month, b.currency, po.dept_id, po.sales_order_id, pso.project_id,
                           0::numeric, b.subtotal
                    from supplier_bill b join purchase_order po on po.id = b.purchase_order_id
                    left join sales_order pso on pso.id = po.sales_order_id
                    where b.status = 'CONFIRMED' and b.deleted_at is null
                      and b.billing_month between :from and :to
                    union all
                    select date_trunc('month', l.line_date)::date, c.currency, coalesce(so.dept_id, p.dept_id),
                           l.order_id, coalesce(so.project_id, l.project_id), 0::numeric, l.amount
                    from expense_cost_line l
                    join expense_claim c on c.id = l.claim_id
                    left join sales_order so on so.id = l.order_id
                    left join project p on p.id = l.project_id
                    where (l.order_id is not null or l.project_id is not null)
                      and c.status in ('CONFIRMED', 'PAID') and c.deleted_at is null
                      and l.line_date between :from and :toEnd
                ), filtered as (select * from lines where true""" + deptFilter + ")\n";
        var monthSql = base + """
                select to_char(month, 'YYYY-MM') as k, null::uuid as id, null as code, null as name, currency,
                       sum(sales) as sales, sum(cost) as cost
                from filtered group by month, currency order by month, currency""";
        var rowSql = base
                + switch (groupBy) {
                    case "dept" -> """
                            select null as k, d.id, d.code, d.name, f.currency, sum(f.sales) as sales, sum(f.cost) as cost
                            from filtered f left join dept d on d.id = f.dept_id
                            group by d.id, d.code, d.name, f.currency""";
                    case "project" -> """
                            select null as k, p.id, p.number as code, p.name, f.currency,
                                   sum(f.sales) as sales, sum(f.cost) as cost
                            from filtered f left join project p on p.id = f.project_id
                            group by p.id, p.number, p.name, f.currency""";
                    default -> """
                            select null as k, so.id, so.number as code, so.title as name, f.currency,
                                   sum(f.sales) as sales, sum(f.cost) as cost
                            from filtered f left join sales_order so on so.id = f.sales_order_id
                            group by so.id, so.number, so.title, f.currency""";
                };

        var monthRows = query(monthSql, range, q);
        var rows = query(rowSql, range, q).stream()
                .map(r -> {
                    var c = Currency.getInstance(r.currency());
                    return new ProfitRow(r.id(), r.code(), r.name(), c, amounts(r.sales(), r.cost(), c));
                })
                .sorted(Comparator.comparing((ProfitRow r) -> r.amounts().profit())
                        .reversed()
                        .thenComparing(r -> r.code() == null ? "￿" : r.code())
                        .thenComparing(r -> r.currency().getCurrencyCode()))
                .toList();

        // 推移：期間の全ての月を並べる（データのない月は 0。0 を省くと AI・グラフで欠損に見える）
        var currencySet = new TreeSet<String>();
        monthRows.forEach(r -> currencySet.add(r.currency()));
        if (currencySet.isEmpty()) currencySet.add(currencies.defaultCurrency().getCurrencyCode());
        var byKey = new LinkedHashMap<String, Raw>();
        monthRows.forEach(r -> byKey.put(r.k() + "/" + r.currency(), r));
        var months = new ArrayList<ProfitMonth>();
        var totals = new LinkedHashMap<String, BigDecimal[]>();
        for (var m = range.from(); !m.isAfter(range.to()); m = m.plusMonths(1)) {
            for (var code : currencySet) {
                var c = Currency.getInstance(code);
                var r = byKey.get(m + "/" + code);
                var sales = r == null ? BigDecimal.ZERO : r.sales();
                var cost = r == null ? BigDecimal.ZERO : r.cost();
                months.add(new ProfitMonth(m.toString(), c, amounts(sales, cost, c)));
                var t = totals.computeIfAbsent(code, k -> new BigDecimal[] {BigDecimal.ZERO, BigDecimal.ZERO});
                t[0] = t[0].add(sales);
                t[1] = t[1].add(cost);
            }
        }
        var totalList = totals.entrySet().stream()
                .map(e -> {
                    var c = Currency.getInstance(e.getKey());
                    return new ProfitTotal(c, amounts(e.getValue()[0], e.getValue()[1], c));
                })
                .toList();
        return new ProfitSummary(range.from().toString(), range.to().toString(), groupBy, months, rows, totalList);
    }

    private List<Raw> query(String sql, Range range, ProfitQuery q) {
        var spec = jdbc.sql(sql)
                .param("from", range.from().atDay(1))
                .param("to", range.to().atDay(1))
                .param("toEnd", range.to().atEndOfMonth());
        if (q.deptId() != null) spec = spec.param("deptIds", depts.selfAndDescendants(q.deptId()));
        if (q.projectId() != null) spec = spec.param("projectId", q.projectId());
        return spec.query(Raw.class).list();
    }

    private Range range(ProfitQuery q) {
        var thisMonth = YearMonth.from(LocalDate.now(clock.withZone(system.zone())));
        var to = q.to() == null || q.to().isBlank() ? thisMonth : month(q.to(), "to");
        var from = q.from() == null || q.from().isBlank() ? to.minusMonths(11) : month(q.from(), "from");
        if (from.isAfter(to)) throw ApiException.badRequest("error.profitRange").withField("from");
        if (from.plusMonths(MAX_MONTHS - 1).isBefore(to))
            throw new ApiException(org.springframework.http.HttpStatus.BAD_REQUEST, "error.profitRangeMax", MAX_MONTHS)
                    .withField("from");
        return new Range(from, to);
    }

    private static YearMonth month(String v, String field) {
        try {
            return YearMonth.parse(v.strip());
        } catch (DateTimeParseException e) {
            throw ApiException.badRequest("error.badRequest").withField(field);
        }
    }

    static ProfitAmounts amounts(BigDecimal sales, BigDecimal cost, Currency c) {
        var profit = sales.subtract(cost);
        var rate = sales.signum() == 0
                ? null
                : profit.multiply(BigDecimal.valueOf(100)).divide(sales, 1, RoundingMode.HALF_UP);
        return new ProfitAmounts(Money.scaled(sales, c), Money.scaled(cost, c), Money.scaled(profit, c), rate);
    }
}
