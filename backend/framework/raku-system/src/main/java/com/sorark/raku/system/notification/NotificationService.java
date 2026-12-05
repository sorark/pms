package com.sorark.raku.system.notification;

import com.sorark.raku.core.api.PageResult;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.system.RakuSystemProperties;
import com.sorark.raku.system.job.JobOptions;
import com.sorark.raku.system.mail.MailRequest;
import com.sorark.raku.system.mail.MailService;
import com.sorark.raku.system.notification.NotificationDtos.NotificationQuery;
import com.sorark.raku.system.notification.NotificationDtos.NotificationResponse;
import com.sorark.raku.system.user.UserNames;
import java.time.Instant;
import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import org.springframework.context.MessageSource;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * 系统内通知（顶栏铃铛）。业务代码在处理中调用 {@link #notify}：
 *
 * <pre>{@code
 * notifications.notify(List.of(ownerId),
 *         Notification.of("customer.shared", actorName, customer.getName())
 *                 .link("/customers?keyword=" + customer.getEmail())
 *                 .withMail());
 * }</pre>
 *
 * <ul>
 *   <li>与业务处理在同一事务中写入：业务回滚时通知也不会留下；邮件在事务提交后作为系统任务发送
 *   <li>不通知操作人本人；已删除、已禁用的用户不通知；邮件只发给有邮箱的用户（每人一封，互相看不到地址）
 *   <li>文字按查看者的语言显示（文案 key 为 notification.&lt;type&gt;）
 * </ul>
 */
@Service
@Transactional(readOnly = true)
public class NotificationService {

    private static final int DEFAULT_PAGE_SIZE = 20;
    private static final int MAX_PAGE_SIZE = 100;
    private static final TypeReference<List<Object>> ARG_LIST = new TypeReference<>() {};

    private final JdbcClient jdbc;
    private final MessageSource messages;
    private final MailService mail;
    private final UserNames userNames;
    private final RakuSystemProperties properties;
    private final JsonMapper json;

    NotificationService(
            JdbcClient jdbc,
            MessageSource messages,
            MailService mail,
            UserNames userNames,
            RakuSystemProperties properties,
            JsonMapper json) {
        this.jdbc = jdbc;
        this.messages = messages;
        this.mail = mail;
        this.userNames = userNames;
        this.properties = properties;
        this.json = json;
    }

    /** 通知多个用户，返回实际通知的人数（不含操作人本人、已删除或已禁用的用户） */
    @Transactional
    public int notify(Collection<UUID> recipients, Notification notification) {
        var actor = currentUserId();
        var ids = new LinkedHashSet<UUID>();
        for (var id : recipients) if (id != null && !id.equals(actor)) ids.add(id);
        if (ids.isEmpty()) return 0;
        var targets = jdbc.sql("""
                        select id, email from sys.app_user
                         where id in (:ids) and deleted_at is null and status = 'ACTIVE'
                        """)
                .param("ids", ids)
                .query((rs, i) -> new Recipient(rs.getObject("id", UUID.class), rs.getString("email")))
                .list();
        var args = json.writeValueAsString(notification.args().stream()
                .map(a -> a instanceof Notification.Message m ? Map.of("key", m.key()) : a)
                .toList());
        for (var r : targets) {
            jdbc.sql("""
                            insert into sys.notification (user_id, type, args, link, actor_id)
                            values (:user, :type, cast(:args as jsonb), :link, :actor)
                            """)
                    .param("user", r.id())
                    .param("type", notification.type())
                    .param("args", args)
                    .param("link", notification.link())
                    .param("actor", actor)
                    .update();
        }
        if (notification.mail()) sendMails(targets, notification);
        return targets.size();
    }

    /** 通知一个用户 */
    @Transactional
    public int notify(UUID recipient, Notification notification) {
        return notify(List.of(recipient), notification);
    }

    private void sendMails(List<Recipient> targets, Notification n) {
        var configured = properties.notification().mailLocale();
        var locale = configured == null || configured.isBlank()
                ? LocaleContextHolder.getLocale()
                : Locale.forLanguageTag(configured);
        var subject = text(n.type(), n.args(), locale);
        var body = new StringBuilder(subject).append("\n");
        var baseUrl = properties.baseUrl();
        if (n.link() != null && baseUrl != null && !baseUrl.isBlank()) {
            body.append("\n")
                    .append(baseUrl.replaceAll("/+$", ""))
                    .append(n.link())
                    .append("\n");
        }
        body.append("\n").append(messages.getMessage("notification.mail.footer", null, "", locale));
        for (var r : targets) {
            if (r.email() == null || r.email().isBlank()) continue;
            mail.send(MailRequest.of(r.email(), subject, body.toString()), JobOptions.SYSTEM);
        }
    }

    /** 自己的通知（新的在前） */
    public PageResult<NotificationResponse> list(UUID userId, NotificationQuery q) {
        var page = q.page() == null || q.page() < 1 ? 1 : q.page();
        var size = q.pageSize() == null || q.pageSize() < 1 ? DEFAULT_PAGE_SIZE : Math.min(q.pageSize(), MAX_PAGE_SIZE);
        var unreadOnly = Boolean.TRUE.equals(q.unread());
        var where = "user_id = :user" + (unreadOnly ? " and read_at is null" : "");
        var total = jdbc.sql("select count(*) from sys.notification where " + where)
                .param("user", userId)
                .query(Long.class)
                .single();
        var rows = jdbc.sql("select id, type, args, link, actor_id, read_at, created_at from sys.notification where "
                        + where + " order by created_at desc, id desc limit :limit offset :offset")
                .param("user", userId)
                .param("limit", size)
                .param("offset", (page - 1) * size)
                .query((rs, i) -> new Row(
                        rs.getObject("id", UUID.class),
                        rs.getString("type"),
                        json.readValue(rs.getString("args"), ARG_LIST),
                        rs.getString("link"),
                        rs.getObject("actor_id", UUID.class),
                        rs.getTimestamp("read_at") != null,
                        rs.getTimestamp("created_at").toInstant()))
                .list();
        var names = userNames.ofIds(rows.stream().map(Row::actorId).toList());
        var locale = LocaleContextHolder.getLocale();
        var list = rows.stream()
                .map(r -> new NotificationResponse(
                        r.id(),
                        r.type(),
                        text(r.type(), r.args(), locale),
                        r.link(),
                        r.read(),
                        names.name(r.actorId()),
                        r.createdAt()))
                .toList();
        return new PageResult<>(list, total, page, size);
    }

    public long unreadCount(UUID userId) {
        return jdbc.sql("select count(*) from sys.notification where user_id = :user and read_at is null")
                .param("user", userId)
                .query(Long.class)
                .single();
    }

    /** 标为已读（只能操作自己的通知；他人的与不存在相同） */
    @Transactional
    public void markRead(UUID userId, UUID id) {
        var exists = jdbc.sql("select count(*) from sys.notification where id = :id and user_id = :user")
                        .param("id", id)
                        .param("user", userId)
                        .query(Long.class)
                        .single()
                > 0;
        if (!exists) throw ApiException.notFound("error.notificationNotFound");
        jdbc.sql("update sys.notification set read_at = now() where id = :id and read_at is null")
                .param("id", id)
                .update();
    }

    @Transactional
    public int markAllRead(UUID userId) {
        return jdbc.sql("update sys.notification set read_at = now() where user_id = :user and read_at is null")
                .param("user", userId)
                .update();
    }

    private String text(String type, List<?> args, Locale locale) {
        var resolved = args.stream()
                .map(a -> switch (a) {
                    case Notification.Message m -> messages.getMessage(m.key(), null, m.key(), locale);
                    case Map<?, ?> m
                    when m.get("key") instanceof String key -> messages.getMessage(key, null, key, locale);
                    case null -> "";
                    default -> String.valueOf(a);
                })
                .toArray();
        return messages.getMessage("notification." + type, resolved, type, locale);
    }

    private static UUID currentUserId() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated()) return null;
        try {
            return UUID.fromString(auth.getName());
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    private record Recipient(UUID id, String email) {}

    private record Row(
            UUID id, String type, List<Object> args, String link, UUID actorId, boolean read, Instant createdAt) {
        Row {
            Objects.requireNonNull(id);
        }
    }
}
