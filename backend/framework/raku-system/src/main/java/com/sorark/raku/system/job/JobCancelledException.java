package com.sorark.raku.system.job;

/** 任务已被取消（{@link JobContext#checkCancelled()} 抛出），处理应就此结束。 */
public class JobCancelledException extends RuntimeException {

    public JobCancelledException() {
        super("job cancelled", null, false, false);
    }
}
