package com.sorark.raku.ai.tool;

/**
 * 工具执行的查询（如 SQL）。不发给 AI，显示在回答的下方，用户可以确认数字是怎样查出来的。放在工具结果的 record 中即可。
 *
 * @param title 查询的目的（用户的语言）
 * @param query 执行的查询
 */
public record AiQuery(String title, String query) {}
