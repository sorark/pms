package com.sorark.raku.system.notification;

import com.sorark.raku.core.api.PageResult;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.system.notification.NotificationDtos.NotificationQuery;
import com.sorark.raku.system.notification.NotificationDtos.NotificationResponse;
import com.sorark.raku.system.notification.NotificationDtos.UnreadCount;
import java.util.UUID;
import org.springdoc.core.annotations.ParameterObject;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** 自己的通知（登录即可，只能查看和操作自己的通知）。发送通知由业务代码调用 {@link NotificationService#notify}。 */
@RestController
@RequestMapping("/api/notifications")
public class NotificationController {

    private final NotificationService service;

    public NotificationController(NotificationService service) {
        this.service = service;
    }

    @GetMapping
    public PageResult<NotificationResponse> list(@ParameterObject NotificationQuery query, Authentication auth) {
        return service.list(userId(auth), query);
    }

    /** 未读件数（顶栏铃铛，前端定期调用） */
    @GetMapping("/unread-count")
    public UnreadCount unreadCount(Authentication auth) {
        return new UnreadCount(service.unreadCount(userId(auth)));
    }

    @PostMapping("/{id}/read")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void read(@PathVariable UUID id, Authentication auth) {
        service.markRead(userId(auth), id);
    }

    @PostMapping("/read-all")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void readAll(Authentication auth) {
        service.markAllRead(userId(auth));
    }

    private static UUID userId(Authentication auth) {
        try {
            return UUID.fromString(auth.getName());
        } catch (IllegalArgumentException | NullPointerException e) {
            throw new ApiException(HttpStatus.FORBIDDEN, "error.forbidden");
        }
    }
}
