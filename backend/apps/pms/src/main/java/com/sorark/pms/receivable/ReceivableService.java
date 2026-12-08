package com.sorark.pms.receivable;

import com.sorark.pms.receivable.ReceivableDtos.Aging;
import com.sorark.pms.receivable.ReceivableDtos.ReceivableRow;
import com.sorark.pms.receivable.ReceivableDtos.ReceivableSummary;
import com.sorark.pms.receivable.ReceivableDtos.ReceivableTotal;
import com.sorark.raku.core.money.Money;
import com.sorark.raku.system.RakuSystemProperties;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Currency;
import java.util.LinkedHashMap;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 売掛金残高：確定した請求書の残高（合計 − 入金済み額）を取引先・通貨ごとに、支払期限からの経過日数で区分して集計する。
 * 入金済み額は現在の値なので、基準日は今日のみ。
 */
@Service
@Transactional(readOnly = true)
public class ReceivableService {

    private final JdbcClient jdbc;
    private final RakuSystemProperties system;
    private final Clock clock;

    public ReceivableService(JdbcClient jdbc, RakuSystemProperties system, Clock clock) {
        this.jdbc = jdbc;
        this.system = system;
        this.clock = clock;
    }

    private record Row(
            UUID partnerId,
            String partnerCode,
            String partnerName,
            String currency,
            int invoiceCount,
            LocalDate oldestDueDate,
            BigDecimal notDue,
            BigDecimal overdue30,
            BigDecimal overdue60,
            BigDecimal overdueOver60,
            BigDecimal total) {}

    public ReceivableSummary summary() {
        var today = LocalDate.now(clock.withZone(system.zone()));
        // 原生 SQL は逻辑删除を自動で除かない
        var rows = jdbc.sql("""
                        select p.id as partner_id, p.code as partner_code, p.name as partner_name, i.currency,
                               count(*) as invoice_count, min(i.due_date) as oldest_due_date,
                               sum(case when i.due_date >= :today then i.total - i.paid_amount else 0 end) as not_due,
                               sum(case when i.due_date < :today and i.due_date >= :today - 30
                                        then i.total - i.paid_amount else 0 end) as overdue30,
                               sum(case when i.due_date < :today - 30 and i.due_date >= :today - 60
                                        then i.total - i.paid_amount else 0 end) as overdue60,
                               sum(case when i.due_date < :today - 60 then i.total - i.paid_amount else 0 end)
                                   as overdue_over60,
                               sum(i.total - i.paid_amount) as total
                        from invoice i join partner p on p.id = i.partner_id
                        where i.status = 'ISSUED' and i.deleted_at is null and i.paid_amount < i.total
                        group by p.id, p.code, p.name, i.currency
                        order by total desc, p.code, i.currency""").param("today", today).query(Row.class).list();
        var result = new ArrayList<ReceivableRow>();
        var totals = new LinkedHashMap<Currency, Totals>();
        for (var r : rows) {
            var currency = Currency.getInstance(r.currency());
            var aging = new Aging(r.notDue(), r.overdue30(), r.overdue60(), r.overdueOver60(), r.total());
            result.add(new ReceivableRow(
                    r.partnerId(),
                    r.partnerCode(),
                    r.partnerName(),
                    currency,
                    r.invoiceCount(),
                    r.oldestDueDate(),
                    scaled(aging, currency)));
            totals.computeIfAbsent(currency, c -> new Totals()).add(r.invoiceCount(), aging);
        }
        return new ReceivableSummary(
                today,
                result,
                totals.entrySet().stream()
                        .map(e -> new ReceivableTotal(
                                e.getKey(), e.getValue().count, scaled(e.getValue().aging, e.getKey())))
                        .toList());
    }

    private static Aging scaled(Aging a, Currency c) {
        return new Aging(
                Money.scaled(a.notDue(), c),
                Money.scaled(a.overdue30(), c),
                Money.scaled(a.overdue60(), c),
                Money.scaled(a.overdueOver60(), c),
                Money.scaled(a.total(), c));
    }

    private static final class Totals {
        int count;
        Aging aging = new Aging(BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO);

        void add(int n, Aging a) {
            count += n;
            aging = new Aging(
                    aging.notDue().add(a.notDue()),
                    aging.overdue30().add(a.overdue30()),
                    aging.overdue60().add(a.overdue60()),
                    aging.overdueOver60().add(a.overdueOver60()),
                    aging.total().add(a.total()));
        }
    }
}
