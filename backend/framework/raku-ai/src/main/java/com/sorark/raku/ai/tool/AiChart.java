package com.sorark.raku.ai.tool;

import java.math.BigDecimal;
import java.util.List;

/**
 * 工具返回的图表（统计结果）。数字直接来自数据库：画面上的图表按这里的数字显示，不是 AI 生成的。
 * AI 收到同样的数字和图表 ID，在回答中写 {@code [[chart:C1]]} 指定显示的位置（不写则不显示）。
 *
 * <pre>{@code
 * return AiChart.of("等级别客户数", "件", List.of("重点", "普通"), List.of(new Series("客户数", List.of(n1, n2))));
 * }</pre>
 *
 * @param title 标题
 * @param unit 数值的单位（件、JPY 等），可为 null
 * @param categories 分类（横轴）：等级、月份等
 * @param series 系列（最多 {@value #MAX_SERIES} 个），各系列的值与 categories 一一对应，null 为没有数据
 * @param personCategories 分类是人的姓名时为 true：发给 AI 的是代号（画面上显示姓名）
 */
public record AiChart(
        String title, String unit, List<String> categories, List<Series> series, boolean personCategories) {

    public static final int MAX_CATEGORIES = 60;
    public static final int MAX_SERIES = 5;

    public record Series(String name, List<BigDecimal> values) {}

    public AiChart {
        categories = List.copyOf(categories);
        series = List.copyOf(series);
        if (categories.size() > MAX_CATEGORIES)
            throw new IllegalArgumentException("Too many categories (max " + MAX_CATEGORIES + ")");
        if (series.isEmpty() || series.size() > MAX_SERIES)
            throw new IllegalArgumentException("1 to " + MAX_SERIES + " series are required");
        for (var s : series)
            if (s.values().size() != categories.size())
                throw new IllegalArgumentException("Series '" + s.name() + "' must have one value per category");
    }

    public static AiChart of(String title, String unit, List<String> categories, List<Series> series) {
        return new AiChart(title, unit, categories, series, false);
    }

    /** 分类是人的姓名（发给 AI 时换成代号） */
    public AiChart withPersonCategories() {
        return new AiChart(title, unit, categories, series, true);
    }
}
