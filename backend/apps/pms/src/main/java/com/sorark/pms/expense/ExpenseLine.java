package com.sorark.pms.expense;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.UUID;

/** 経費の明細：利用日・区分・内容（交通費は区間）・支払先・金額（税込）・受注（任意、月度粗利の原価に計上） */
@Embeddable
public record ExpenseLine(
        @Column(nullable = false) LocalDate expenseDate,

        @Enumerated(EnumType.STRING) @Column(nullable = false, length = 20)
        ExpenseCategory category,

        @Column(nullable = false, length = 200) String description,
        @Column(length = 100) String payee,
        @Column(nullable = false, precision = 15, scale = 2) BigDecimal amount,
        @Column(length = 200) String note,
        UUID orderId,
        /** プロジェクト（任意）。受注を指定した明細は受注のプロジェクト */
        UUID projectId) {

    /** 列の小数位にそろえる（検査済みの値なので丸めは発生しない） */
    public ExpenseLine {
        amount = amount == null ? null : amount.setScale(2, RoundingMode.UNNECESSARY);
    }
}
