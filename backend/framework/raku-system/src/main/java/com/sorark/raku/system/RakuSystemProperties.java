package com.sorark.raku.system;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * 系统管理配置（raku.system.*）。
 *
 * @param bootstrapAdminPassword 系统中还没有任何用户时，用此密码创建超级管理员 admin；为空则不创建。
 *     生产环境首次部署时通过环境变量设置，登录后立即修改密码
 * @param maxLoginFailures 连续登录失败多少次后锁定账号
 * @param lockDuration 锁定时长
 * @param passwordMinLength 密码最短长度
 */
@ConfigurationProperties("raku.system")
public record RakuSystemProperties(
        String bootstrapAdminPassword,
        @DefaultValue("5") int maxLoginFailures,
        @DefaultValue("15m") Duration lockDuration,
        @DefaultValue("8") int passwordMinLength) {}
