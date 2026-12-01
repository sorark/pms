package com.sorark.raku.system.job;

import com.sorark.raku.system.file.FileDtos.FileResponse;
import com.sorark.raku.system.file.FileService;
import java.io.IOException;
import java.io.OutputStream;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Locale;
import java.util.UUID;
import org.springframework.context.MessageSource;

/** 执行中的任务：报告进度、检查取消、写结果说明与结果文件。 */
public class JobContext {

    /** 进度最多每隔多久写一次数据库 */
    private static final Duration PROGRESS_INTERVAL = Duration.ofMillis(500);

    /** 生成结果文件的内容 */
    @FunctionalInterface
    public interface ContentWriter {
        void write(OutputStream out) throws IOException;
    }

    private final UUID id;
    private final UUID userId;
    private final Locale locale;
    private final int attempt;
    private final JobStore store;
    private final FileService files;
    private final MessageSource messages;
    private final Clock clock;

    private int progress = -1;
    private Instant progressWrittenAt = Instant.MIN;
    private volatile boolean cancelled;

    JobContext(
            UUID id,
            UUID userId,
            Locale locale,
            int attempt,
            JobStore store,
            FileService files,
            MessageSource messages,
            Clock clock) {
        this.id = id;
        this.userId = userId;
        this.locale = locale;
        this.attempt = attempt;
        this.store = store;
        this.files = files;
        this.messages = messages;
        this.clock = clock;
    }

    public UUID id() {
        return id;
    }

    /** 提交人；定时任务为 null */
    public UUID userId() {
        return userId;
    }

    /** 提交时的语言（结果文件的表头等按此语言生成） */
    public Locale locale() {
        return locale;
    }

    /** 第几次执行（从 1 开始；重试时大于 1） */
    public int attempt() {
        return attempt;
    }

    /** 报告进度（0-100）。频繁调用也只会每 0.5 秒写一次数据库；同时检查取消 */
    public void progress(int percent) {
        var p = Math.clamp(percent, 0, 100);
        if (p == progress) return;
        var now = clock.instant();
        if (p < 100 && now.isBefore(progressWrittenAt.plus(PROGRESS_INTERVAL))) return;
        progress = p;
        progressWrittenAt = now;
        if (store.progress(id, p)) cancelled = true;
        if (cancelled) throw new JobCancelledException();
    }

    /** 按已处理件数报告进度 */
    public void progress(long done, long total) {
        progress(total <= 0 ? 0 : (int) (done * 100 / total));
    }

    /** 是否已被取消（用户取消或任务已被回收）。长时间的处理应定期检查 */
    public boolean isCancelled() {
        if (!cancelled && store.cancelRequested(id)) cancelled = true;
        return cancelled;
    }

    /** 心跳时发现已被取消 */
    void markCancelled() {
        cancelled = true;
    }

    boolean cancelledFlag() {
        return cancelled;
    }

    /** 已被取消时抛出 {@link JobCancelledException} 结束处理（已提交的数据不会回滚） */
    public void checkCancelled() {
        if (cancelled || isCancelled()) throw new JobCancelledException();
    }

    /** 结果说明，按提交时的语言翻译，如 message("job.import.done", ok, ng) */
    public void message(String code, Object... args) {
        store.message(id, messages.getMessage(code, args, code, locale));
    }

    /** 按提交时的语言翻译文案（结果文件的表头等） */
    public String text(String code, Object... args) {
        return messages.getMessage(code, args, code, locale);
    }

    /**
     * 生成结果文件（用户可在任务中心下载）。内容先写到临时文件，完成后保存到文件存储。
     *
     * @param fileName 下载时的文件名，扩展名决定 Content-Type
     */
    public FileResponse writeResult(String fileName, ContentWriter writer) {
        try {
            var temp = Files.createTempFile("raku-job-", ".tmp");
            try {
                try (var out = Files.newOutputStream(temp)) {
                    writer.write(out);
                }
                FileResponse saved;
                try (var in = Files.newInputStream(temp)) {
                    saved = files.store(fileName, in, Files.size(temp), userId);
                }
                store.resultFile(id, saved.id());
                return saved;
            } finally {
                Files.deleteIfExists(temp);
            }
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
