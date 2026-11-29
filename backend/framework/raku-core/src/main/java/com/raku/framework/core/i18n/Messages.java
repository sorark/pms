package com.raku.framework.core.i18n;

import jakarta.servlet.http.HttpServletRequest;
import java.util.Locale;
import org.springframework.context.MessageSource;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.web.servlet.LocaleResolver;

/** 取当前请求语言的文案。 */
public class Messages {

    private final MessageSource messageSource;
    private final LocaleResolver localeResolver;

    public Messages(MessageSource messageSource, LocaleResolver localeResolver) {
        this.messageSource = messageSource;
        this.localeResolver = localeResolver;
    }

    /** Controller 内（DispatcherServlet 已设置 LocaleContextHolder） */
    public String get(String code, Object... args) {
        return get(LocaleContextHolder.getLocale(), code, args);
    }

    /** 过滤器链内（如 Spring Security 的 401/403 处理），需从请求解析语言 */
    public String get(HttpServletRequest request, String code, Object... args) {
        return get(localeResolver.resolveLocale(request), code, args);
    }

    private String get(Locale locale, String code, Object... args) {
        return messageSource.getMessage(code, args, code, locale);
    }
}
