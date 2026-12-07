package com.sorark.raku.system.mail;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * 要发送的邮件（纯文本，可带附件）。
 *
 * <pre>{@code
 * mail.send(MailRequest.of(to, "请求书", "正文").attach(pdfFileId, "請求書_S2026-0001.pdf"));
 * }</pre>
 *
 * @param to 收件人
 * @param cc 抄送，可为空
 * @param subject 标题
 * @param text 正文
 * @param attachments 附件，可为空（合计大小上限 raku.system.mail.max-attachment-size）
 */
public record MailRequest(
        List<String> to, List<String> cc, String subject, String text, List<MailAttachment> attachments) {

    public MailRequest {
        to = to == null ? List.of() : List.copyOf(to);
        cc = cc == null ? List.of() : List.copyOf(cc);
        attachments = attachments == null ? List.of() : List.copyOf(attachments);
    }

    /** 没有附件 */
    public MailRequest(List<String> to, List<String> cc, String subject, String text) {
        this(to, cc, subject, text, List.of());
    }

    public static MailRequest of(String to, String subject, String text) {
        return new MailRequest(List.of(to), List.of(), subject, text);
    }

    /** 加一个附件（附件名为文件的原始文件名） */
    public MailRequest attach(UUID fileId) {
        return attach(fileId, null);
    }

    /** 加一个附件，指定附件名 */
    public MailRequest attach(UUID fileId, String filename) {
        var list = new ArrayList<>(attachments);
        list.add(new MailAttachment(fileId, filename));
        return new MailRequest(to, cc, subject, text, list);
    }
}
