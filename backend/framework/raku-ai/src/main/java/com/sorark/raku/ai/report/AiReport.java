package com.sorark.raku.ai.report;

import java.time.LocalDate;

/**
 * AI 报告草稿（月报、概况说明等）。业务系统实现并注册为 Bean，前端调用 {@code POST /api/ai/reports/{type}}，
 * 框架作为后台任务（任务中心显示进度，完成后下载 Markdown 文件）执行：取得 {@link #data} → 交给模型写草稿。
 *
 * <ul>
 *   <li>以提交人的身份执行，{@link #data} 中 Service 的权限检查照常有效；{@link #permission()} 不满足时返回 403
 *   <li>数据用专用的精简 record：姓名加 {@code @AiSensitive(NAME)}（发给 AI 的是代号，报告中换回姓名），
 *       其他个人信息加 {@code @AiSensitive} 或不放进去。统计结果可以用 {@code AiChart}（报告中为表格）
 *   <li>数字由系统计算后放进 data，不要让 AI 计算；报告是草稿，由用户确认、修改后使用
 * </ul>
 *
 * @param <P> 参数（record），如期间
 */
public interface AiReport<P> {

    /** 报告种类，如 {@code customer.overview} */
    String type();

    Class<P> paramsType();

    /** 需要的权限码；为 null 时登录即可 */
    default String permission() {
        return null;
    }

    /** 报告用的数据（发给 AI） */
    Object data(P params);

    /** 写作要求（英文，给 AI 看）：读者、要写的内容、结构等 */
    String instructions(P params);

    /** 下载时的文件名（不含扩展名） */
    default String fileName(P params) {
        return type() + "-" + LocalDate.now();
    }
}
