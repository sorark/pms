package com.sorark.raku.system.job;

/**
 * 异步任务的处理。业务系统声明为 Bean，用 {@link JobService#submit} 提交，由后台线程执行：
 *
 * <pre>{@code
 * @Component
 * class CustomerExportJob implements JobHandler<CustomerQuery> {
 *     public String type() { return "customer.export"; }
 *     public Class<CustomerQuery> paramsType() { return CustomerQuery.class; }
 *     public void run(CustomerQuery query, JobContext ctx) {
 *         ctx.writeResult("customers.csv", out -> { ... ctx.progress(done, total); ... });
 *     }
 * }
 * }</pre>
 *
 * <ul>
 *   <li>以提交人的身份与语言执行（{@code SecurityContextHolder}、{@code LocaleContextHolder}），
 *       创建人、操作记录等照常记录；定时任务没有提交人
 *   <li>不在事务中执行：需要事务时调用 Service（各自的 @Transactional），大量数据分批提交
 *   <li>抛出 {@code ApiException} 视为业务错误（不重试），错误信息为其 code 的翻译；
 *       其他异常按 {@link #maxAttempts()} 重试，最终失败时显示通用错误信息（详情在服务器日志）
 *   <li>任务名称的文案 key 为 {@code job.type.<type>}，在业务系统的 messages*.properties 中定义
 * </ul>
 *
 * @param <P> 参数类型（record），提交时序列化为 JSON 保存
 */
public interface JobHandler<P> {

    /** 任务类型，全局唯一，如 customer.export */
    String type();

    Class<P> paramsType();

    void run(P params, JobContext context) throws Exception;

    /** 最多执行几次（含第一次）。默认 1：不自动重试；发送邮件等可重试的处理设为 3 等 */
    default int maxAttempts() {
        return 1;
    }
}
