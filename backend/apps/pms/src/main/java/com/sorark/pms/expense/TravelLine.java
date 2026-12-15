package com.sorark.pms.expense;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.UUID;

/**
 * 旅費交通費の明細。金額は Service で計算する：交通費 = 片道運賃（unitAmount）×（往復なら 2）、宿泊費 = 入力額、
 * 日当 = 利用日に適用される旅費規程の定額
 */
@Embeddable
public record TravelLine(
        @Column(nullable = false) LocalDate lineDate,

        @Enumerated(EnumType.STRING) @Column(nullable = false, length = 20)
        TravelLineType type,

        @Enumerated(EnumType.STRING) @Column(length = 20) TransportMode transport,
        @Column(length = 100) String fromPlace,
        @Column(length = 100) String toPlace,
        @Column(nullable = false) boolean roundTrip,
        @Column(nullable = false, precision = 15, scale = 2) BigDecimal unitAmount,
        @Column(nullable = false, precision = 15, scale = 2) BigDecimal amount,
        @Column(nullable = false, length = 200) String purpose,
        @Column(length = 200) String note,
        UUID orderId,
        UUID projectId) {

    /** 列の小数位にそろえる（検査済みの値なので丸めは発生しない） */
    public TravelLine {
        unitAmount = unitAmount == null ? null : unitAmount.setScale(2, RoundingMode.UNNECESSARY);
        amount = amount == null ? null : amount.setScale(2, RoundingMode.UNNECESSARY);
    }
}
