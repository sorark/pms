package com.sorark.pms.purchase;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import java.time.LocalDate;
import java.time.temporal.TemporalAdjusters;
import java.util.Locale;

/**
 * 支払条件の警告（下請法・フリーランス法：受領後 60 日以内の支払）。保存はできる（下請法の適用は資本金などで決まり、システムでは判断しない）。
 *
 * <p>締切制度では「月末締め翌月末払い」までが 60 日以内とみなされるため、支払日が締日の 1 か月後より遅いと警告する。
 */
public enum PaymentTermsWarning {
    /** 支払条件が未設定（注文書に支払期日を書けない） */
    MISSING,
    /** 締日から支払日まで 1 か月を超える */
    OVER_60;

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }

    @JsonCreator
    public static PaymentTermsWarning from(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }

    /** 締日・支払月（0 当月 / 1 翌月 …）・支払日（31 は月末）から警告を判定する。問題がなければ null */
    public static PaymentTermsWarning of(Integer closingDay, Integer paymentMonth, Integer paymentDay) {
        if (closingDay == null || paymentMonth == null || paymentDay == null) return MISSING;
        // 31 日がある月を基準にする（締日・支払日の 31 は月末）
        var base = LocalDate.of(2027, 1, 1);
        var closing = day(base, closingDay);
        var payment = day(base.plusMonths(paymentMonth), paymentDay);
        var limit = closingDay >= 28 ? day(base.plusMonths(1), 31) : closing.plusMonths(1);
        return payment.isAfter(limit) ? OVER_60 : null;
    }

    private static LocalDate day(LocalDate month, int day) {
        var last = month.with(TemporalAdjusters.lastDayOfMonth());
        return day >= last.getDayOfMonth() ? last : month.withDayOfMonth(day);
    }
}
