package com.sorark.raku.ai.action;

/**
 * 对话中 AI 可以「提案」的数据修改。业务系统实现并注册为 Bean 即可（框架自带承认申请的处理）。
 *
 * <p>流程：AI 调用 {@link #propose} 生成提案（只校验、读取当前值，不修改数据）→ 画面显示变更内容 → 用户按「确认执行」后
 * 前端调用 {@code POST /api/ai/actions/{name}}，框架再调用 {@link #execute}。AI 自己不能执行。
 *
 * <ul>
 *   <li>以当前登录用户的身份执行，Service 中的权限检查照常有效；{@link #permission()} 不满足时不提供给 AI，执行也返回 403
 *   <li>{@link #propose} 返回的参数原样带到 {@link #execute}：其中的 {@code version} 由 propose 按当前数据填写（乐观锁），
 *       提案后数据被他人修改时执行返回 409。参数中名为 version 的项目不给 AI 看
 *   <li>execute 必须自己完成全部校验（参数来自前端，不能信任 propose 的结果）
 *   <li>提案的标题和变更内容只显示给用户，不发给 AI，可以含姓名
 * </ul>
 *
 * @param <P> 参数（record）。用 Jackson 的 {@code @JsonPropertyDescription} 写说明
 */
public interface AiAction<P> {

    /** 名称（英文字母、数字、下划线），同时是 AI 的工具名，如 {@code update_customer} */
    String name();

    /** 给 AI 看的说明（英文）：能改什么 */
    String description();

    Class<P> paramsType();

    /** 需要的权限码；为 null 时登录即可（由 Service 自行检查） */
    default String permission() {
        return null;
    }

    /** 生成提案：校验参数、读取当前值，不修改数据。不能执行时抛出 ApiException（信息转告用户） */
    AiProposal<P> propose(P params);

    /** 执行（用户确认后）。返回给用户的结果信息（已按请求语言翻译） */
    String execute(P params);
}
