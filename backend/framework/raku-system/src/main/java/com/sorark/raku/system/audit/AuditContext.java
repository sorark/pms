package com.sorark.raku.system.audit;

import java.util.UUID;
import org.springframework.security.core.context.SecurityContextHolder;

/** 当前请求的审计上下文（线程内）：操作日志 ID、操作人、操作对象。 */
public final class AuditContext {

    private static final ThreadLocal<AuditContext> CURRENT = new ThreadLocal<>();

    final UUID logId = UUID.randomUUID();
    final long startNanos = System.nanoTime();
    UUID userId;
    String username;
    String targetType;
    String targetId;

    private AuditContext() {}

    static AuditContext start() {
        var ctx = new AuditContext();
        CURRENT.set(ctx);
        return ctx;
    }

    static AuditContext current() {
        return CURRENT.get();
    }

    static void clear() {
        CURRENT.remove();
    }

    /** 登录等未认证接口中，手动指定操作人（如登录时尝试的用户名） */
    public static void setActor(UUID userId, String username) {
        var ctx = CURRENT.get();
        if (ctx == null) return;
        ctx.userId = userId;
        ctx.username = username;
    }

    /** 手动指定操作对象（默认取路径变量 id 或新增实体的 id） */
    public static void setTarget(String type, String id) {
        var ctx = CURRENT.get();
        if (ctx == null) return;
        if (type != null) ctx.targetType = type;
        ctx.targetId = id;
    }

    /** 当前登录用户 ID（JWT 的 subject）；未登录返回 null */
    static UUID currentUserId() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated()) return null;
        try {
            return UUID.fromString(auth.getName());
        } catch (IllegalArgumentException e) {
            return null;
        }
    }
}
