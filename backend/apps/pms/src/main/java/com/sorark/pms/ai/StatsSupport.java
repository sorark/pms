package com.sorark.pms.ai;

import com.sorark.raku.ai.tool.AiChart;
import com.sorark.raku.ai.tool.AiChart.Series;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.context.MessageSource;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * 统计工具共用：执行预先定义的聚合 SQL（AI 只选择分组方式与指标、填写期间，不写 SQL），生成图表。
 * 图表的数字直接来自数据库：画面上的图表按这些数字显示，不是 AI 生成的。
 */
@Component
class StatsSupport {

    /** 没有分类的值（如没有部署）的显示 */
    static final String NONE = "-";

    private final JdbcClient jdbc;
    private final MessageSource messages;

    StatsSupport(JdbcClient jdbc, MessageSource messages) {
        this.jdbc = jdbc;
        this.messages = messages;
    }

    JdbcClient jdbc() {
        return jdbc;
    }

    String msg(String key) {
        return messages.getMessage(key, null, key, LocaleContextHolder.getLocale());
    }

    /** 查询 k（分类）/ v（数值）两列，保持 SQL 的顺序 */
    Map<String, BigDecimal> query(JdbcClient.StatementSpec spec) {
        var rows = new LinkedHashMap<String, BigDecimal>();
        spec.query((rs, i) -> rows.put(rs.getString("k"), rs.getBigDecimal("v")))
                .list();
        return rows;
    }

    /** 金额按币种统一小数位（日元没有小数）；件数 / 人数（currency 为 null）原样 */
    private static BigDecimal scaled(BigDecimal v, java.util.Currency currency) {
        return currency == null ? v : com.sorark.raku.core.money.Money.scaled(v, currency);
    }

    /**
     * 图表。{@code labels} 把分类的值换成显示用的文字（没有时原样）；{@code fixedOrder} 不为空时按它的顺序显示，
     * 没有数据的分类为 0（状态、种别等固定的分类）；为空时按查询结果的顺序，最多 {@value AiChart#MAX_CATEGORIES} 个。
     */
    AiChart chart(
            String title,
            String unit,
            String seriesName,
            Map<String, BigDecimal> data,
            List<String> fixedOrder,
            java.util.function.Function<String, String> labels,
            java.util.Currency currency) {
        var categories = new ArrayList<String>();
        var values = new ArrayList<BigDecimal>();
        if (fixedOrder != null && !fixedOrder.isEmpty()) {
            for (var key : fixedOrder) {
                categories.add(labels.apply(key));
                values.add(scaled(data.getOrDefault(key, BigDecimal.ZERO), currency));
            }
        } else {
            for (var e : data.entrySet()) {
                if (categories.size() >= AiChart.MAX_CATEGORIES) break;
                categories.add(e.getKey() == null ? NONE : labels.apply(e.getKey()));
                values.add(scaled(e.getValue(), currency));
            }
        }
        return AiChart.of(title, unit, categories, List.of(new Series(seriesName, values)));
    }
}
