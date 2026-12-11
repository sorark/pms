package com.sorark.pms.payable;

import com.sorark.pms.partner.TransferFeeBearer;
import com.sorark.pms.payable.PayableDtos.PayableRow;
import com.sorark.pms.payable.PayableDtos.PayableSummary;
import com.sorark.pms.payable.PayableDtos.PayableTotal;
import com.sorark.raku.core.money.Money;
import com.sorark.raku.system.RakuSystemProperties;
import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Currency;
import java.util.LinkedHashMap;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** 買掛金残高：確定した仕入の残高（合計 − 支払済み額）を仕入先・通貨ごとに集計する。 */
@Service
@Transactional(readOnly = true)
public class PayableService {

    private final JdbcClient jdbc;
    private final RakuSystemProperties system;
    private final Clock clock;

    public PayableService(JdbcClient jdbc, RakuSystemProperties system, Clock clock) {
        this.jdbc = jdbc;
        this.system = system;
        this.clock = clock;
    }

    public PayableSummary summary() {
        var today = LocalDate.now(clock.withZone(system.zone()));
        var rows = jdbc.sql("""
                        select p.id, p.code, p.name, p.transfer_fee_bearer, b.currency,
                               count(*) as bill_count,
                               sum(b.total - b.paid_amount) as balance,
                               sum(case when b.due_date < :today then b.total - b.paid_amount else 0 end) as overdue,
                               min(b.due_date) as next_due
                        from supplier_bill b
                        join partner p on p.id = b.partner_id
                        where b.deleted_at is null and b.status = 'CONFIRMED' and b.total > b.paid_amount
                        group by p.id, p.code, p.name, p.transfer_fee_bearer, b.currency
                        order by balance desc, p.code""")
                .param("today", today)
                .query((rs, n) -> {
                    var currency = Currency.getInstance(rs.getString("currency"));
                    return new PayableRow(
                            rs.getObject("id", UUID.class),
                            rs.getString("code"),
                            rs.getString("name"),
                            TransferFeeBearer.valueOf(rs.getString("transfer_fee_bearer")),
                            currency,
                            rs.getInt("bill_count"),
                            Money.scaled(rs.getBigDecimal("balance"), currency),
                            Money.scaled(rs.getBigDecimal("overdue"), currency),
                            rs.getObject("next_due", LocalDate.class));
                })
                .list();
        var totals = new LinkedHashMap<Currency, PayableTotal>();
        for (var r : rows)
            totals.merge(
                    r.currency(),
                    new PayableTotal(r.currency(), r.billCount(), r.balance(), r.overdue()),
                    (a, b) -> new PayableTotal(
                            a.currency(),
                            a.billCount() + b.billCount(),
                            a.balance().add(b.balance()),
                            a.overdue().add(b.overdue())));
        return new PayableSummary(today, rows, new ArrayList<>(totals.values()));
    }
}
