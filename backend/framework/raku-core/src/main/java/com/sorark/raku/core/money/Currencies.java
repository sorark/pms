package com.sorark.raku.core.money;

import com.sorark.raku.core.error.ApiException;
import java.util.Currency;
import java.util.List;
import org.springframework.http.HttpStatus;

/** 系统启用的币种（raku.money.currencies）。业务 Service 写入金额前用 {@link #resolve} 确定币种。 */
public class Currencies {

    private final List<Currency> enabled;

    public Currencies(RakuMoneyProperties properties) {
        this.enabled = List.copyOf(properties.currencies());
    }

    /** 启用的币种，第一个为默认币种；为空表示不限制 */
    public List<Currency> enabled() {
        return enabled;
    }

    /** 默认币种（启用列表的第一个），未配置时为 null */
    public Currency defaultCurrency() {
        return enabled.isEmpty() ? null : enabled.getFirst();
    }

    /**
     * 请求中的币种 → 实际使用的币种：未指定时取默认币种；不在启用列表中返回 400 {@code error.currencyNotAllowed}；
     * 未配置启用列表且未指定时返回 400 {@code error.currencyRequired}。
     */
    public Currency resolve(Currency requested) {
        if (requested == null) {
            if (enabled.isEmpty()) throw ApiException.badRequest("error.currencyRequired");
            return defaultCurrency();
        }
        if (!enabled.isEmpty() && !enabled.contains(requested)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "error.currencyNotAllowed", requested.getCurrencyCode());
        }
        return requested;
    }
}
