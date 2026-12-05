package com.sorark.raku.system.notification;

import java.util.Arrays;
import java.util.List;
import java.util.Objects;

/**
 * 要发送的通知。文字不在发送时生成：保存文案 key（{@code notification.<type>}）与参数，
 * 显示时按查看者的语言翻译，所以业务系统要在 messages*.properties 中为三种语言定义文案。
 *
 * <pre>{@code
 * notifications.notify(userIds,
 *         Notification.of("customer.shared", actorName, customer.getName())
 *                 .link("/customers?keyword=" + customer.getEmail())
 *                 .withMail());
 * }</pre>
 *
 * @param type 通知种类，如 customer.shared；文案 key 为 notification.&lt;type&gt;
 * @param args 文案的插值参数（{0} {1} …）：字符串，或 {@link #message(String)}（显示时按查看者的语言翻译的文案 key）
 * @param link 点击后打开的画面（前端路由路径，以 / 开头），可为空
 * @param mail 是否同时发送邮件（收件人有邮箱时）
 */
public record Notification(String type, List<Object> args, String link, boolean mail) {

    public Notification {
        Objects.requireNonNull(type, "type");
        args = args == null ? List.of() : List.copyOf(args);
        if (link != null && !link.startsWith("/")) throw new IllegalArgumentException("link must start with /");
    }

    public static Notification of(String type, Object... args) {
        return new Notification(
                type,
                Arrays.stream(args)
                        .map(a -> a instanceof Message ? a : a == null ? "" : String.valueOf(a))
                        .toList(),
                null,
                false);
    }

    /**
     * 参数中要翻译的文案（如申请种类的名称）。保存的是 key，显示时按查看者的语言翻译：
     * {@code Notification.of("approval.approved", Notification.message("approval.type.x"), summary)}
     */
    public static Message message(String key) {
        return new Message(key);
    }

    /** 显示时翻译的参数 */
    public record Message(String key) {
        public Message {
            Objects.requireNonNull(key, "key");
        }
    }

    public Notification link(String link) {
        return new Notification(type, args, link, mail);
    }

    /** 同时发送邮件：标题为通知的文字，正文带画面链接（配置了 raku.system.base-url 时） */
    public Notification withMail() {
        return new Notification(type, args, link, true);
    }
}
