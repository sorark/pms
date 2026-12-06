package com.sorark.raku.ai.action;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;

/**
 * 修改的提案。
 *
 * @param title 显示给用户的标题，如「修改客户「ABC 商事」」（不发给 AI）
 * @param changes 变更内容（不发给 AI，只把项目名告诉 AI）
 * @param params 执行时使用的参数（含按当前数据填写的 version）
 */
public record AiProposal<P>(String title, List<AiChange> changes, P params) {

    /**
     * 一项变更。
     *
     * @param label 项目名
     * @param before 修改前（新建等没有时为 null）
     * @param after 修改后
     */
    public record AiChange(
            String label, @Schema(nullable = true) String before, String after) {}
}
