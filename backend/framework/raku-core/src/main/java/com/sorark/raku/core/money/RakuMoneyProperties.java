package com.sorark.raku.core.money;

import java.util.Currency;
import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * 金额配置（raku.money.*）。
 *
 * @param currencies 系统启用的币种（ISO 4217），第一个为默认币种。只启用一种时前端不显示币种选择，请求可省略币种；
 *     业务扩展到外币时在这里追加即可，表结构与接口不变。为空表示不限制（请求必须指定币种）
 */
@ConfigurationProperties("raku.money")
public record RakuMoneyProperties(@DefaultValue List<Currency> currencies) {}
