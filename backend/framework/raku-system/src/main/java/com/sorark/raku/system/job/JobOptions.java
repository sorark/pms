package com.sorark.raku.system.job;

import java.time.Instant;

/**
 * 提交任务的选项。
 *
 * @param runAt 最早执行时刻，为空时立即执行
 * @param dedupKey 去重 key：已有相同 key 的任务时不再提交（返回已有的任务）
 * @param system true：作为系统任务提交（没有提交人，不显示在操作人的任务中心，以系统身份执行）。
 *     用于操作的附带处理，如给他人发送通知邮件（不应让操作人看到收件人地址等）
 */
public record JobOptions(Instant runAt, String dedupKey, boolean system) {

    public static final JobOptions DEFAULT = new JobOptions(null, null, false);

    /** 系统任务：没有提交人 */
    public static final JobOptions SYSTEM = new JobOptions(null, null, true);

    public JobOptions(Instant runAt, String dedupKey) {
        this(runAt, dedupKey, false);
    }
}
