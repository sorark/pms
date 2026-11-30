package com.sorark.raku.core.money;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.Currency;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** 前端据此决定是否显示币种选择、默认币种（需登录） */
@RestController
public class MoneySettingsController {

    private final Currencies currencies;

    public MoneySettingsController(Currencies currencies) {
        this.currencies = currencies;
    }

    public record MoneySettings(
            List<Currency> currencies,
            @Schema(nullable = true) Currency defaultCurrency) {}

    @GetMapping("/api/settings/money")
    public MoneySettings money() {
        return new MoneySettings(currencies.enabled(), currencies.defaultCurrency());
    }
}
