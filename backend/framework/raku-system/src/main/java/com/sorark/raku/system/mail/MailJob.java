package com.sorark.raku.system.mail;

import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.system.RakuSystemProperties;
import com.sorark.raku.system.file.FileObject;
import com.sorark.raku.system.file.FileService;
import com.sorark.raku.system.job.JobContext;
import com.sorark.raku.system.job.JobHandler;
import jakarta.mail.MessagingException;
import jakarta.mail.internet.AddressException;
import jakarta.mail.internet.MimeMessage;
import java.io.IOException;
import java.util.List;
import java.util.stream.Collectors;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.mail.MailParseException;
import org.springframework.mail.MailPreparationException;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Component;

/**
 * 发送邮件的后台任务。SMTP 由 spring.mail.*（host、port、username、password 等）配置，
 * 发件人为 raku.system.mail.from；未配置时任务失败（不重试）。
 */
@Component
class MailJob implements JobHandler<MailRequest> {

    static final String TYPE = "raku.mail";

    private final ObjectProvider<JavaMailSender> sender;
    private final RakuSystemProperties properties;
    private final FileService files;

    MailJob(ObjectProvider<JavaMailSender> sender, RakuSystemProperties properties, FileService files) {
        this.sender = sender;
        this.properties = properties;
        this.files = files;
    }

    @Override
    public String type() {
        return TYPE;
    }

    @Override
    public Class<MailRequest> paramsType() {
        return MailRequest.class;
    }

    @Override
    public int maxAttempts() {
        return Math.max(properties.mail().maxAttempts(), 1);
    }

    /** 纯文本（UTF-8）；有附件时为 multipart，附件内容从 FileStorage 读取 */
    private MimeMessage message(JavaMailSender mailSender, String from, MailRequest request) {
        var message = mailSender.createMimeMessage();
        try {
            // 有附件时为 multipart/mixed（正文 + 附件），不用 related 的嵌套结构
            var helper = request.attachments().isEmpty()
                    ? new MimeMessageHelper(message, "UTF-8")
                    : new MimeMessageHelper(message, MimeMessageHelper.MULTIPART_MODE_MIXED, "UTF-8");
            helper.setFrom(from);
            helper.setTo(request.to().toArray(String[]::new));
            if (!request.cc().isEmpty()) helper.setCc(request.cc().toArray(String[]::new));
            helper.setSubject(request.subject());
            helper.setText(request.text());
            if (!request.attachments().isEmpty()) attach(helper, request.attachments());
        } catch (AddressException e) {
            throw ApiException.badRequest("error.mailAddressInvalid");
        } catch (MessagingException e) {
            throw new MailPreparationException(e);
        }
        return message;
    }

    private void attach(MimeMessageHelper helper, List<MailAttachment> attachments) throws MessagingException {
        var found = files
                .findAll(attachments.stream().map(MailAttachment::fileId).collect(Collectors.toSet()))
                .stream()
                .collect(Collectors.toMap(FileObject::getId, f -> f));
        for (var a : attachments) {
            var file = found.get(a.fileId());
            // 提交后文件被删除：重试也不会成功
            if (file == null) throw ApiException.badRequest("error.fileNotFound");
            byte[] content;
            try (var in = files.openContent(file)) {
                content = in.readAllBytes();
            } catch (IOException e) {
                throw ApiException.badRequest("error.fileNotFound");
            }
            var name = a.filename() == null || a.filename().isBlank() ? file.getOriginalName() : a.filename();
            helper.addAttachment(name, new ByteArrayResource(content), file.getContentType());
        }
    }

    @Override
    public void run(MailRequest request, JobContext ctx) {
        var mailSender = sender.getIfAvailable();
        var from = properties.mail().from();
        if (mailSender == null || from == null || from.isBlank())
            throw ApiException.badRequest("error.mailNotConfigured");
        try {
            // 连接失败等其他 MailException 按 maxAttempts 重试
            mailSender.send(message(mailSender, from, request));
        } catch (MailParseException e) {
            throw ApiException.badRequest("error.mailAddressInvalid"); // 地址格式错误：重试也不会成功
        }
        ctx.message("job.mail.sent", String.join(", ", request.to()));
    }
}
