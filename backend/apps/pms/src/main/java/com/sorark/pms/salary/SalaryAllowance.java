package com.sorark.pms.salary;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import java.math.BigDecimal;
import java.math.RoundingMode;

/**
 * 手当：名称・月額・課税かどうか（通勤手当は非課税）・割増賃金の基礎に含めるか（家族手当・通勤手当・住宅手当などは除外できる）
 */
@Embeddable
public record SalaryAllowance(
        @Column(nullable = false, length = 50) String name,
        @Column(nullable = false, precision = 15, scale = 2) BigDecimal amount,
        @Column(nullable = false) boolean taxable,
        @Column(nullable = false) boolean overtimeBase) {

    /** 列の小数位にそろえる（検査済みの値なので丸めは発生しない） */
    public SalaryAllowance {
        amount = amount == null ? null : amount.setScale(2, RoundingMode.UNNECESSARY);
    }
}
