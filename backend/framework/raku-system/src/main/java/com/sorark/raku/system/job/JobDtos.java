package com.sorark.raku.system.job;

import com.sorark.raku.system.file.FileDtos.FileResponse;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public final class JobDtos {

    private JobDtos() {}

    /**
     * 任务。
     *
     * @param title 任务名称（job.type.&lt;type&gt; 的翻译）
     * @param message 结果说明（提交时的语言）
     * @param resultFile 结果文件，下载：GET /api/files/{id}/content
     * @param errorMessage 失败原因（提交时的语言）
     * @param cancelRequested 已请求取消、等待处理结束
     */
    public record JobResponse(
            UUID id,
            String type,
            String title,
            JobStatus status,
            int progress,
            @Schema(nullable = true) String message,
            @Schema(nullable = true) FileResponse resultFile,
            @Schema(nullable = true) String errorMessage,
            int attempts,
            int maxAttempts,
            boolean cancelRequested,
            @Schema(nullable = true) UUID createdBy,
            @Schema(nullable = true) String createdByName,
            Instant createdAt,
            @Schema(nullable = true) Instant startedAt,
            @Schema(nullable = true) Instant finishedAt) {}

    /**
     * 任务一览的查询条件。
     *
     * @param all true：所有人的任务（含定时任务），需要 system:job:view；默认只查自己提交的
     */
    public record JobQuery(Integer page, Integer pageSize, String status, String type, Boolean all, String sort) {}

    /**
     * 任务中心：自己提交的任务中未结束的件数与最近的几件。
     *
     * @param active 等待中与执行中的件数
     */
    public record RecentJobs(long active, List<JobResponse> list) {}
}
