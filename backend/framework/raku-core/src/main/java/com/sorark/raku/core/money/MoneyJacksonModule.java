package com.sorark.raku.core.money;

import java.math.BigDecimal;
import tools.jackson.core.JsonGenerator;
import tools.jackson.databind.SerializationContext;
import tools.jackson.databind.module.SimpleModule;
import tools.jackson.databind.ser.std.StdSerializer;

/**
 * 接口 JSON 中 {@link BigDecimal} 一律输出为字符串（{@code "12345.67"}，不用科学计数法），避免前端按浮点数解析丢失精度。
 * 请求中金额传字符串或数字都可以（Jackson 默认允许字符串转数字）。
 */
public class MoneyJacksonModule extends SimpleModule {

    public MoneyJacksonModule() {
        super("raku-money");
        addSerializer(BigDecimal.class, new PlainStringSerializer());
    }

    static final class PlainStringSerializer extends StdSerializer<BigDecimal> {
        PlainStringSerializer() {
            super(BigDecimal.class);
        }

        @Override
        public void serialize(BigDecimal value, JsonGenerator gen, SerializationContext ctx) {
            gen.writeString(value.toPlainString());
        }
    }
}
