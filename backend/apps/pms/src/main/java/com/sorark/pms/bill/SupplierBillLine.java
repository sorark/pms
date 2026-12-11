package com.sorark.pms.bill;

import com.sorark.pms.invoice.TaxCategory;
import com.sorark.pms.order.OrderUnit;
import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.UUID;

/**
 * 仕入明細（集合表 supplier_bill_line の一行）。金額・精算額は Service で計算した値。
 *
 * <p>精算（発注明細が上下割のとき）：稼働時間を入力、基準時間・単価は保存時に発注明細から写す。精算額は超過が正、控除が負。
 * 数値は列の小数位にそろえて保持する（変更の有無の判定と修改历史の表記のため）。
 */
@Embeddable
public record SupplierBillLine(
        @Column(name = "line_id", nullable = false) UUID lineId,
        /** 発注明細（purchase_order_line.line_id）。発注によらない明細は null */
        UUID purchaseLineId,

        @Column(nullable = false, length = 100) String item,
        /** 要員（発注明細から） */
        UUID employeeId,

        @Enumerated(EnumType.STRING) @Column(nullable = false, length = 10)
        OrderUnit unit,

        @Column(nullable = false, precision = 15, scale = 2) BigDecimal unitPrice,
        @Column(nullable = false, precision = 9, scale = 2) BigDecimal quantity,
        /** 単価 × 数量（通貨の小数位で切り捨て） */
        @Column(nullable = false, precision = 15, scale = 2) BigDecimal amount,

        @Enumerated(EnumType.STRING) @Column(nullable = false, length = 10)
        TaxCategory taxCategory,

        @Column(precision = 5, scale = 2) BigDecimal workHours,
        @Column(precision = 4, scale = 1) BigDecimal lowerHours,
        @Column(precision = 4, scale = 1) BigDecimal upperHours,
        @Column(precision = 15, scale = 2) BigDecimal excessRate,
        @Column(precision = 15, scale = 2) BigDecimal deductionRate,
        /** 精算額（超過は正、控除は負）。精算なし・稼働時間未入力は null */
        @Column(precision = 15, scale = 2) BigDecimal settlementAmount,

        @Column(length = 500) String note) {

    public SupplierBillLine {
        unitPrice = scale(unitPrice, 2);
        quantity = scale(quantity, 2);
        amount = scale(amount, 2);
        workHours = scale(workHours, 2);
        lowerHours = scale(lowerHours, 1);
        upperHours = scale(upperHours, 1);
        excessRate = scale(excessRate, 2);
        deductionRate = scale(deductionRate, 2);
        settlementAmount = scale(settlementAmount, 2);
    }

    /** 精算条件（上下割）がある明細 */
    public boolean hasSettlement() {
        return lowerHours != null;
    }

    /** 税抜金額：金額 + 精算額 */
    public BigDecimal netAmount() {
        return settlementAmount == null ? amount : amount.add(settlementAmount);
    }

    private static BigDecimal scale(BigDecimal v, int scale) {
        return v == null ? null : v.setScale(scale, RoundingMode.UNNECESSARY);
    }
}
