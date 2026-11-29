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
 * @param file 文件上传
 */
@ConfigurationProperties("raku.system")
public record RakuSystemProperties(
        String bootstrapAdminPassword,
        @DefaultValue("5") int maxLoginFailures,
        @DefaultValue("15m") Duration lockDuration,
        @DefaultValue("8") int passwordMinLength,
        ZoneId timeZone,
        @DefaultValue File file) {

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
}
