package com.sorark.pms.order;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.UUID;

/**
 * 受注明細（受注の集合表 sales_order_line の一行）。金額は Service で計算した値。
 *
 * <p>数値は列の小数位にそろえて保持する（DB から読んだ値と比較して変更の有無を判定し、修改历史にも同じ表記で記録するため）。
 */
@Embeddable
public record SalesOrderLine(
        /** 明細 ID：編集しても変わらない（将来の売上計上などから参照） */
        @Column(name = "line_id", nullable = false) UUID lineId,
        @Column(nullable = false, length = 100) String item,
        /** 担当要員（社員・BP）、未定のときは null */
        UUID employeeId,

        @Enumerated(EnumType.STRING) @Column(nullable = false, length = 10)
        OrderUnit unit,

        @Column(nullable = false, precision = 15, scale = 2) BigDecimal unitPrice,
        @Column(nullable = false, precision = 9, scale = 2) BigDecimal quantity,
        @Column(nullable = false, precision = 15, scale = 2) BigDecimal amount,
        /** 明細期間（null は受注期間と同じ） */
        LocalDate startDate,
        LocalDate endDate,

        @Enumerated(EnumType.STRING) @Column(nullable = false, length = 10)
        Settlement settlement,

        @Column(precision = 4, scale = 1) BigDecimal lowerHours,
        @Column(precision = 4, scale = 1) BigDecimal upperHours,
        @Column(precision = 15, scale = 2) BigDecimal excessRate,
        @Column(precision = 15, scale = 2) BigDecimal deductionRate,
        @Column(length = 500) String note) {

    /** 列の小数位にそろえる（検査済みの値なので丸めは発生しない） */
    public SalesOrderLine {
        unitPrice = scale(unitPrice, 2);
        quantity = scale(quantity, 2);
        amount = scale(amount, 2);
        lowerHours = scale(lowerHours, 1);
        upperHours = scale(upperHours, 1);
        excessRate = scale(excessRate, 2);
        deductionRate = scale(deductionRate, 2);
    }

    private static BigDecimal scale(BigDecimal v, int scale) {
        return v == null ? null : v.setScale(scale, RoundingMode.UNNECESSARY);
    }
}
