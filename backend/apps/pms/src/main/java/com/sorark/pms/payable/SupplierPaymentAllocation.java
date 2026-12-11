package com.sorark.pms.payable;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.UUID;

/**
 * 消込（支払の集合表 supplier_payment_allocation の一行）：仕入に充当した額（振り込んだ額）と、先方負担で差し引いた振込手数料。
 * 仕入の支払済み額は amount + fee。数値は列の小数位にそろえて保持する（変更の判定と修改历史の表記のため）。
 */
@Embeddable
public record SupplierPaymentAllocation(
        @Column(nullable = false) UUID billId,
        @Column(nullable = false, precision = 15, scale = 2) BigDecimal amount,
        @Column(nullable = false, precision = 15, scale = 2) BigDecimal fee) {

    public SupplierPaymentAllocation {
        amount = amount.setScale(2, RoundingMode.UNNECESSARY);
        fee = fee.setScale(2, RoundingMode.UNNECESSARY);
    }

    /** 仕入の支払済みになる額（消込額 + 手数料） */
    public BigDecimal settled() {
        return amount.add(fee);
    }
}
