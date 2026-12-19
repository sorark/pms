package com.sorark.pms.yearend;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;

/** 配偶者・扶養親族：氏名・続柄・生年月日・所得の見積額・同居・障害者・国外居住（年齢と所得で控除の種類が決まる） */
@Embeddable
public record YearEndDependent(
        @Column(nullable = false, length = 100) String name,
        @Column(length = 100) String nameKana,

        @Enumerated(EnumType.STRING) @Column(nullable = false, length = 20)
        DependentRelation relation,

        @Column(nullable = false) LocalDate birthDate,
        /** 合計所得金額の見積額 */
        @Column(nullable = false, precision = 15, scale = 2) BigDecimal income,
        @Column(nullable = false) boolean livingTogether,

        @Enumerated(EnumType.STRING) @Column(nullable = false, length = 20)
        Disability disability,

        @Column(nullable = false) boolean nonResident,
        @Column(length = 200) String note) {

    /** 列の小数位にそろえる（検査済みの値なので丸めは発生しない） */
    public YearEndDependent {
        income = income == null ? null : income.setScale(2, RoundingMode.UNNECESSARY);
    }
}
