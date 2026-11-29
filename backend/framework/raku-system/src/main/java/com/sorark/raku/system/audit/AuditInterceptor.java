package com.sorark.raku.system.audit;

import com.sorark.raku.core.api.ErrorResponse;
import com.sorark.raku.system.user.SysUser;
import com.sorark.raku.system.user.SysUserRepository;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.HandlerMapping;

/** 对标注了 {@link AuditLog} 的接口记录操作日志。日志写入失败不影响业务。 */
public class AuditInterceptor implements HandlerInterceptor {

    private static final Logger log = LoggerFactory.getLogger(AuditInterceptor.class);

    private final AuditWriter writer;
    private final SysUserRepository users;

    public AuditInterceptor(AuditWriter writer, SysUserRepository users) {
        this.writer = writer;
        this.users = users;
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        var annotation = annotation(handler);
        if (annotation == null) return true;
        var ctx = AuditContext.start();
        ctx.userId = AuditContext.currentUserId();
        if (ctx.userId != null)
            ctx.username = users.findById(ctx.userId).map(SysUser::getUsername).orElse(null);
        if (!annotation.target().isEmpty()) ctx.targetType = annotation.target();
        if (request.getAttribute(HandlerMapping.URI_TEMPLATE_VARIABLES_ATTRIBUTE) instanceof Map<?, ?> vars
                && vars.get("id") instanceof String id) {
            ctx.targetId = id;
        }
        return true;
    }

    @Override
    public void afterCompletion(
            HttpServletRequest request, HttpServletResponse response, Object handler, Exception ex) {
        var annotation = annotation(handler);
        var ctx = AuditContext.current();
        if (annotation == null || ctx == null) return;
        try {
            var errorCode = (String) request.getAttribute(ErrorResponse.CODE_ATTRIBUTE);
            if (ex instanceof AccessDeniedException) errorCode = "error.forbidden";
            else if (ex != null && errorCode == null) errorCode = "error.internal";
            boolean success = ex == null && response.getStatus() < 400;
            writer.writeLog(
                    ctx,
                    annotation.value(),
                    success,
                    success ? null : errorCode,
                    request.getRemoteAddr(),
                    request.getHeader("User-Agent"),
                    (int) TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - ctx.startNanos));
        } catch (RuntimeException e) {
            log.warn("Failed to write audit log for {}", annotation.value(), e);
        } finally {
            AuditContext.clear();
        }
    }

    private static AuditLog annotation(Object handler) {
        return handler instanceof HandlerMethod m ? m.getMethodAnnotation(AuditLog.class) : null;
    }
}
