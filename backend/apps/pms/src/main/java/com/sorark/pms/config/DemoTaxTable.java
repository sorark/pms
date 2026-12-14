package com.sorark.pms.config;

import com.sorark.pms.payroll.WithholdingTaxTable;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;

/**
 * 演示用の源泉徴収税額表（概算）。給与所得控除・基礎控除・扶養控除の月額と税率から作った近似値で、国税庁の月額表ではない。 本番では国税庁の月額表を CSV
 * にして取り込む。前端 mocks/payroll-data.ts の demoTaxRows と同じ計算
 */
final class DemoTaxTable {

    private DemoTaxTable() {}

    static final String NOTE = "演示用の概算値（国税庁の月額表を取り込んでください）";

    static List<WithholdingTaxTable.Row> rows() {
        var rows = new ArrayList<WithholdingTaxTable.Row>();
        var zero = BigDecimal.ZERO;
        rows.add(new WithholdingTaxTable.Row(
                zero,
                BigDecimal.valueOf(88_000),
                List.of(zero, zero, zero, zero, zero, zero, zero, zero),
                zero,
                zero,
                new BigDecimal("3.063")));
        var lower = 88_000;
        while (lower < 740_000) {
            var step = lower < 290_000 ? 2_000 : 3_000;
            var upper = Math.min(lower + step, 740_000);
            rows.add(row(lower, BigDecimal.valueOf(upper), zero, zero));
            lower = upper;
        }
        rows.add(row(740_000, null, new BigDecimal("20.42"), new BigDecimal("40.84")));
        return rows;
    }

    private static WithholdingTaxTable.Row row(int lower, BigDecimal upper, BigDecimal koRate, BigDecimal otsuRate) {
        var ko = new ArrayList<BigDecimal>();
        for (int n = 0; n <= 7; n++) ko.add(BigDecimal.valueOf(ko(lower, n)));
        return new WithholdingTaxTable.Row(
                BigDecimal.valueOf(lower), upper, ko, BigDecimal.valueOf(otsu(lower)), koRate, otsuRate);
    }

    /** 甲欄の概算（10 円未満切り捨て） */
    static long ko(double x, int dependents) {
        double deduction;
        if (x <= 158_333) deduction = 54_167;
        else if (x <= 299_999) deduction = x * 0.3 + 6_667;
        else if (x <= 549_999) deduction = x * 0.2 + 36_667;
        else if (x <= 708_330) deduction = x * 0.1 + 91_667;
        else deduction = 162_500;
        var b = x - deduction - 48_334 - 31_667 * dependents;
        if (b <= 0) return 0;
        double tax;
        if (b <= 162_500) tax = b * 0.05105;
        else if (b <= 275_000) tax = b * 0.1021 - 8_296;
        else if (b <= 579_167) tax = b * 0.2042 - 36_374;
        else if (b <= 750_000) tax = b * 0.23483 - 54_113;
        else tax = b * 0.33693 - 130_688;
        return Math.max(0, (long) Math.floor(tax / 10) * 10);
    }

    /** 乙欄の概算 */
    static long otsu(double x) {
        return Math.max((long) Math.floor(x * 0.1021 / 10) * 10, ko(x, 0) * 2);
    }
}
