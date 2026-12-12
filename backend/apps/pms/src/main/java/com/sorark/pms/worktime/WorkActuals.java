package com.sorark.pms.worktime;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * 作業実績：承認済みの作業表の受注明細ごとの時間。請求書・仕入の稼働時間の初期値と、入力値が実績と違うときの注意に使う。
 * 承認前（未提出・承認中・差し戻し）の時間は含めない
 */
@Component
@Transactional(readOnly = true)
public class WorkActuals {

    /** 対象月（月初日）× 受注明細 × 社員 */
    public record Key(LocalDate month, UUID orderLineId, UUID employeeId) {}

    private final JdbcClient jdbc;

    public WorkActuals(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** 指定した月・受注明細の承認済み時間（社員別） */
    public Map<Key, BigDecimal> approved(Collection<LocalDate> months, Collection<UUID> orderLineIds) {
        var lineIds = orderLineIds.stream().filter(Objects::nonNull).distinct().toList();
        if (months.isEmpty() || lineIds.isEmpty()) return Map.of();
        var map = new HashMap<Key, BigDecimal>();
        jdbc.sql("""
                        select wm.month, we.order_line_id, wm.employee_id, sum(we.hours) as hours
                        from work_entry we
                                 join work_month wm on wm.id = we.month_id and wm.deleted_at is null
                        where we.deleted_at is null
                          and wm.status = 'APPROVED'
                          and wm.month in (:months)
                          and we.order_line_id in (:lineIds)
                        group by wm.month, we.order_line_id, wm.employee_id
                        """)
                .param("months", List.copyOf(months))
                .param("lineIds", lineIds)
                .query(rs -> {
                    map.put(
                            new Key(
                                    rs.getObject("month", LocalDate.class),
                                    rs.getObject("order_line_id", UUID.class),
                                    rs.getObject("employee_id", UUID.class)),
                            rs.getBigDecimal("hours"));
                });
        return map;
    }

    /** 1 か月・1 明細の承認済み時間（employeeId を指定するとその社員の分だけ）。承認済みの作業がなければ null */
    public static BigDecimal hours(Map<Key, BigDecimal> approved, YearMonth month, UUID orderLineId, UUID employeeId) {
        if (orderLineId == null) return null;
        var first = month.atDay(1);
        return approved.entrySet().stream()
                .filter(e -> e.getKey().month().equals(first)
                        && e.getKey().orderLineId().equals(orderLineId)
                        && (employeeId == null || e.getKey().employeeId().equals(employeeId)))
                .map(Map.Entry::getValue)
                .reduce(BigDecimal::add)
                .orElse(null);
    }

    /** 受注の作業実績（月 × 明細 × 社員、承認済みかどうか別）。受注詳細に表示する */
    public List<OrderActualRow> ofOrder(UUID orderId) {
        return jdbc.sql("""
                        select wm.month, we.order_line_id, wm.employee_id, e.code, e.name,
                               wm.status = 'APPROVED' as approved, sum(we.hours) as hours
                        from work_entry we
                                 join work_month wm on wm.id = we.month_id and wm.deleted_at is null
                                 join employee e on e.id = wm.employee_id
                                 join sales_order_line l on l.line_id = we.order_line_id and l.deleted_at is null
                        where we.deleted_at is null and l.order_id = :orderId
                        group by wm.month, we.order_line_id, wm.employee_id, e.code, e.name, wm.status
                        order by wm.month desc, e.code
                        """)
                .param("orderId", orderId)
                .query((rs, i) -> new OrderActualRow(
                        YearMonth.from(rs.getObject("month", LocalDate.class)).toString(),
                        rs.getObject("order_line_id", UUID.class),
                        rs.getObject("employee_id", UUID.class),
                        rs.getString("code"),
                        rs.getString("name"),
                        rs.getBoolean("approved"),
                        rs.getBigDecimal("hours")))
                .list();
    }

    /** 受注の作業実績の 1 行（month は yyyy-MM、approved は作業表が承認済みかどうか） */
    public record OrderActualRow(
            String month,
            UUID orderLineId,
            UUID employeeId,
            String employeeCode,
            String employeeName,
            boolean approved,
            BigDecimal hours) {}
}
