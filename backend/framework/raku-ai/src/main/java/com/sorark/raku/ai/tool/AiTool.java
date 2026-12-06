package com.sorark.raku.ai.tool;

/**
 * 对话中 AI 可以调用的查询。业务系统实现并注册为 Bean 即可（框架自带承认申请的查询）。
 *
 * <ul>
 *   <li>只做查询，不修改数据
 *   <li>以当前登录用户的身份执行：Service 中的权限检查照常有效；{@link #permission()} 不满足时不提供给 AI
 *   <li>返回 record（或其列表）。姓名等个人信息用 {@link AiSensitive} 标注，不会发给 AI
 *   <li>返回专用的精简 record（只含回答问题需要的项目），不要直接返回画面用的 DTO：节省费用，也避免多发数据
 *   <li>结果中可以带画面的路径（如 {@code /customers/123}），AI 会在回答中给出链接
 * </ul>
 *
 * @param <P> 参数（record）。组件都是可选的；用 Jackson 的 {@code @JsonPropertyDescription} 写说明
 */
public interface AiTool<P> {

    /** 工具名（英文字母、数字、下划线），如 {@code search_customers} */
    String name();

    /** 给 AI 看的说明（英文）：能查什么、什么时候用 */
    String description();

    Class<P> paramsType();

    /** 需要的权限码；为 null 时登录即可（数据范围由 Service 自行控制） */
    default String permission() {
        return null;
    }

    Object call(P params);
}
