package com.sorark.raku.system.mail;

import java.util.List;

/**
 * 要发送的邮件（纯文本）。
 *
 * @param to 收件人
 * @param cc 抄送，可为空
 * @param subject 标题
 * @param text 正文
 */
public record MailRequest(List<String> to, List<String> cc, String subject, String text) {

    public MailRequest {
        to = to == null ? List.of() : List.copyOf(to);
        cc = cc == null ? List.of() : List.copyOf(cc);
    }

    public static MailRequest of(String to, String subject, String text) {
        return new MailRequest(List.of(to), List.of(), subject, text);
    }
}
