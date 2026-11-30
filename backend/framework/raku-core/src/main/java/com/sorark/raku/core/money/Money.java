package com.sorark.raku.core.money;

import com.sorark.raku.core.error.ApiException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Currency;

/**
 * 金额工具。约定：
 *
 * <ul>
 *   <li>数据库 {@code numeric(15,2)} + 币种列 {@code currency varchar(3)}（ISO 4217，如 JPY / USD / CNY），Java 为
 *       {@link BigDecimal} + {@link Currency}
 *   <li>接口 JSON 中金额为字符串（{@code "12345.67"}，见 {@link MoneyJacksonModule}），币种为代码字符串
 *   <li>小数位由币种决定（JPY 0 位，USD / CNY 2 位）：写入前 {@link #requireScale} 校验，响应时 {@link #scaled}
 *       统一位数
 *   <li>计算舍入必须显式指定 {@link RoundingMode}（如消费税的尾数处理是业务规则，由业务代码决定）
 * </ul>
 */
public final class Money {

    /** 小数位超过币种允许位数时的错误码，参数：币种代码、允许的位数 */
    public static final String SCALE_ERROR = "error.amountScale";

    private Money() {}

    /** 币种的小数位数（JPY 为 0，USD 为 2） */
    public static int digits(Currency currency) {
        return Math.max(currency.getDefaultFractionDigits(), 0);
    }

    /** 金额的小数位不能超过币种允许的位数（{@code 1000.00} 对 JPY 合法，{@code 1000.5} 不合法），否则 400 */
    public static void requireScale(BigDecimal amount, Currency currency) {
        if (amount == null || currency == null) return;
        if (amount.stripTrailingZeros().scale() > digits(currency)) {
            throw new ApiException(
                    org.springframework.http.HttpStatus.BAD_REQUEST,
                    SCALE_ERROR,
                    currency.getCurrencyCode(),
                    digits(currency));
        }
    }

    /** 按币种统一小数位（已通过 requireScale 的金额不会丢失精度）：JPY {@code 1000.00 → 1000}，USD {@code 5 → 5.00} */
    public static BigDecimal scaled(BigDecimal amount, Currency currency) {
        if (amount == null || currency == null) return amount;
        return amount.setScale(digits(currency), RoundingMode.UNNECESSARY);
    }

    /** 按币种的小数位舍入，舍入方式由调用方指定 */
    public static BigDecimal round(BigDecimal amount, Currency currency, RoundingMode mode) {
        return amount.setScale(digits(currency), mode);
    }
}
