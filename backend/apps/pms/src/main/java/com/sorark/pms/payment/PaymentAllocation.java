package com.sorark.pms.payment;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.UUID;

/**
 * 消込（入金の集合表 payment_allocation の一行）：請求書に充当した額と、先方が差し引いた振込手数料。
 * 請求書の入金済み額は amount + fee。数値は列の小数位にそろえて保持する（変更の判定と修改历史の表記のため）。
 */
@Embeddable
public record PaymentAllocation(
        @Column(nullable = false) UUID invoiceId,
        @Column(nullable = false, precision = 15, scale = 2) BigDecimal amount,
        @Column(nullable = false, precision = 15, scale = 2) BigDecimal fee) {

    public PaymentAllocation {
        amount = amount.setScale(2, RoundingMode.UNNECESSARY);
        fee = fee.setScale(2, RoundingMode.UNNECESSARY);
    }

    /** 請求書の入金済みになる額（消込額 + 手数料） */
    public BigDecimal settled() {
        return amount.add(fee);
    }
}
