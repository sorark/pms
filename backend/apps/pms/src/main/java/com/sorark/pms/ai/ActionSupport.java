package com.sorark.pms.ai;

import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.core.money.Currencies;
import com.sorark.raku.core.money.Money;
import jakarta.validation.Validator;
import java.math.BigDecimal;
import java.text.NumberFormat;
import java.time.LocalDate;
import java.util.Currency;
import java.util.Locale;
import java.util.Objects;
import java.util.function.Function;
import org.springframework.context.MessageSource;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.stereotype.Component;

/**
 * 修改提案共用：文案（按用户的语言）、代码 → ID、参数的解析与显示。
 *
 * <p>提案的标题和变更内容只显示给用户、不发给 AI，所以可以含姓名等；错误信息（IllegalArgumentException）是英文，转告 AI。
 */
@Component
class ActionSupport {

    final AiLookup lookup;
    private final MessageSource messages;
    private final Validator validator;
    final Currencies currencies;

    ActionSupport(AiLookup lookup, MessageSource messages, Validator validator, Currencies currencies) {
        this.lookup = lookup;
        this.messages = messages;
        this.validator = validator;
        this.currencies = currencies;
    }

    /**
     * 执行前校验要交给 Service 的请求：画面的接口由控制器的 @Valid 校验，这里直接调 Service 不会经过，所以自己做
     * （参数来自前端，不能信任）。不合法时返回 400，提示第一项问题。
     */
    <T> T validated(T request) {
        var violations = validator.validate(request);
        if (violations.isEmpty()) return request;
        var first = violations.stream()
                .sorted(java.util.Comparator.comparing(v -> v.getPropertyPath().toString()))
                .findFirst()
                .orElseThrow();
        throw new ApiException(
                org.springframework.http.HttpStatus.BAD_REQUEST,
                "error.aiActionInvalid",
                first.getPropertyPath() + ": " + first.getMessage());
    }

    String msg(String key, Object... args) {
        return messages.getMessage(key, args, key, LocaleContextHolder.getLocale());
    }

    /** 项目名 */
    String field(String name) {
        return msg("ai.field." + name);
    }

    String yesNo(boolean value) {
        return msg(value ? "ai.yes" : "ai.no");
    }

    /** 空值显示为「-」 */
    static String text(Object value) {
        return value == null || value.toString().isBlank() ? "-" : value.toString();
    }

    /** 金额：按币种的小数位，带千位分隔符，如 1,500,000 JPY */
    String money(BigDecimal amount, Currency currency) {
        if (amount == null) return "-";
        var scaled = Money.scaled(amount, currency);
        var format = NumberFormat.getInstance(LocaleContextHolder.getLocale());
        format.setMinimumFractionDigits(currency.getDefaultFractionDigits());
        format.setMaximumFractionDigits(currency.getDefaultFractionDigits());
        return format.format(scaled) + " " + currency.getCurrencyCode();
    }

    static boolean blank(String s) {
        return s == null || s.isBlank();
    }

    /** 参数为 null（或空白）时保持原值，否则解析 */
    static <T> T keepOrParse(String param, T current, Function<String, T> parser) {
        return blank(param) ? current : parser.apply(param.strip());
    }

    /** 英文枚举值（不区分大小写）→ 枚举；不合法时让 AI 知道可选的值 */
    static <E extends Enum<E>> E parseEnum(Class<E> type, String value, String what) {
        var allowed = new StringBuilder();
        for (var e : type.getEnumConstants()) {
            if (e.name().equalsIgnoreCase(value.strip())) return e;
            if (allowed.length() > 0) allowed.append(", ");
            allowed.append(e.name().toLowerCase(Locale.ROOT));
        }
        throw new IllegalArgumentException(what + " must be one of: " + allowed);
    }

    static LocalDate date(String what, LocalDate value) {
        return Objects.requireNonNull(value, what + " is required");
    }
}
