package com.sorark.raku.system.notification;

import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;
import java.util.UUID;

public final class NotificationDtos {

    private NotificationDtos() {}

    /**
     * 通知。
     *
     * @param type 通知种类
     * @param title 通知的文字（按请求的语言翻译）
     * @param link 点击后打开的画面（前端路由路径）
     * @param actorName 操作人姓名；系统处理为空
     */
    public record NotificationResponse(
            UUID id,
            String type,
            String title,
            @Schema(nullable = true) String link,
            boolean read,
            @Schema(nullable = true) String actorName,
            Instant createdAt) {}

    /**
     * 通知一览的查询条件。
     *
     * @param unread true：只查未读
     */
    public record NotificationQuery(Integer page, Integer pageSize, Boolean unread) {}

    public record UnreadCount(long count) {}
}
