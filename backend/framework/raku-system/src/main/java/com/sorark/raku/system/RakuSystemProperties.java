package com.sorark.raku.system;

import java.time.Duration;
import java.time.ZoneId;
import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;
import org.springframework.util.unit.DataSize;

/**
 * 系统管理配置（raku.system.*）。
 *
 * @param bootstrapAdminPassword 系统中还没有任何用户时，用此密码创建超级管理员 admin；为空则不创建。
 *     生产环境首次部署时通过环境变量设置，登录后立即修改密码
 * @param maxLoginFailures 连续登录失败多少次后锁定账号
 * @param lockDuration 锁定时长
 * @param passwordMinLength 密码最短长度
 * @param timeZone 按日期查询（如操作日志的起止日期）时使用的时区，默认为服务器时区
 * @param userOptionsPermission 选择用户的下拉框选项（/api/system/users/options，只返回账号与姓名）需要的权限码。
 *     默认 system:user:view（只有能查看用户管理的人）；普通用户也要选择负责人等时，设为空字符串（登录即可）或业务系统的权限码
 * @param file 文件上传
 * @param job 异步任务
 * @param mail 发送邮件（SMTP 服务器由 spring.mail.* 配置）
 * @param baseUrl 前端的网址（如 https://pms.example.com），用于邮件中的画面链接；为空时邮件不带链接
 * @param notification 系统内通知
 * @param passwordLink 设置密码链接（新建用户的邀请、重置密码）
 */
@ConfigurationProperties("raku.system")
public record RakuSystemProperties(
        String bootstrapAdminPassword,
        @DefaultValue("5") int maxLoginFailures,
        @DefaultValue("15m") Duration lockDuration,
        @DefaultValue("8") int passwordMinLength,
        ZoneId timeZone,
        @DefaultValue("system:user:view") String userOptionsPermission,
        @DefaultValue File file,
        @DefaultValue Job job,
        @DefaultValue Mail mail,
        String baseUrl,
        @DefaultValue Notification notification,
        @DefaultValue PasswordLink passwordLink) {

    public ZoneId zone() {
        return timeZone != null ? timeZone : ZoneId.systemDefault();
    }

    /**
     * @param maxSize 单个文件最大大小
     * @param allowedExtensions 允许的扩展名（小写，不含点）
     * @param localDir 本地存储目录（storage=local 时）
     */
    public record File(
            @DefaultValue("20MB") DataSize maxSize,

            @DefaultValue({
                "pdf", "png", "jpg", "jpeg", "gif", "webp", "txt", "csv", "xlsx", "xls", "docx", "doc", "pptx", "ppt",
                "zip"
            })
            List<String> allowedExtensions,

            @DefaultValue("./data/files") String localDir) {}

    /**
     * 异步任务（后台处理）。
     *
     * @param enabled 本服务器是否执行任务。关闭后仍可提交，由其他服务器执行（如只让批处理专用的服务器执行）
     * @param concurrency 同时执行的任务数
     * @param pollInterval 多久检查一次新任务
     * @param heartbeatInterval 执行中的任务多久更新一次心跳
     * @param staleTimeout 心跳超过多久未更新视为服务器已停止，任务被回收（能重试的重新执行，否则失败）
     * @param retryDelay 失败后重试的等待时间（第 n 次重试等待 n 倍）
     * @param shutdownTimeout 服务器停止时等待执行中任务结束的时间，超时的任务之后由回收处理
     * @param schedules 定时任务：到时刻生成一条任务（多台服务器也只生成一条），时区为 time-zone
     */
    public record Job(
            @DefaultValue("true") boolean enabled,
            @DefaultValue("4") int concurrency,
            @DefaultValue("2s") Duration pollInterval,
            @DefaultValue("30s") Duration heartbeatInterval,
            @DefaultValue("5m") Duration staleTimeout,
            @DefaultValue("1m") Duration retryDelay,
            @DefaultValue("30s") Duration shutdownTimeout,
            List<Schedule> schedules) {

        public Job {
            schedules = schedules == null ? List.of() : List.copyOf(schedules);
        }
    }

    /**
     * @param type 任务类型（JobHandler.type()）
     * @param cron Spring 的 cron 表达式（秒 分 时 日 月 周），如 "0 0 2 * * *" 为每天 2 点
     */
    public record Schedule(String type, String cron) {}

    /**
     * @param from 发件人地址，如 no-reply@example.com；未设置时不能发送
     * @param maxAttempts 发送失败（连接 SMTP 失败等）时最多尝试几次
     * @param maxAttachmentSize 一封邮件的附件合计大小上限（SMTP 服务器通常限制 10～25MB，编码后约增大 1/3）
     */
    public record Mail(
            String from,
            @DefaultValue("3") int maxAttempts,
            @DefaultValue("10MB") DataSize maxAttachmentSize) {}

    /**
     * 设置密码链接的有效期。
     *
     * @param inviteTtl 新建用户的邀请链接
     * @param resetTtl 重置密码的链接
     */
    public record PasswordLink(
            @DefaultValue("72h") Duration inviteTtl,
            @DefaultValue("24h") Duration resetTtl) {}

    /**
     * @param retention 通知保存多久，过期的由定时任务删除（已读、未读都删除）
     * @param cleanupCron 删除过期通知的时刻（Spring cron，时区为 time-zone）；"-" 为不删除
     * @param mailLocale 通知邮件的语言（如 ja）。收件人的语言未知，为空时用操作人当前的语言
     */
    public record Notification(
            @DefaultValue("90d") Duration retention,
            @DefaultValue("0 30 3 * * *") String cleanupCron,
            String mailLocale) {}
}
