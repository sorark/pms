package com.sorark.raku.system.job;

import java.time.Instant;

/**
 * 提交任务的选项。
 *
 * @param runAt 最早执行时刻，为空时立即执行
 * @param dedupKey 去重 key：已有相同 key 的任务时不再提交（返回已有的任务）
 */
public record JobOptions(Instant runAt, String dedupKey) {

    public static final JobOptions DEFAULT = new JobOptions(null, null);
}
