package com.sorark.raku.system.mail;

import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.system.RakuSystemProperties;
import com.sorark.raku.system.job.JobContext;
import com.sorark.raku.system.job.JobHandler;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.mail.MailParseException;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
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

    MailJob(ObjectProvider<JavaMailSender> sender, RakuSystemProperties properties) {
        this.sender = sender;
        this.properties = properties;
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

    @Override
    public void run(MailRequest request, JobContext ctx) {
        var mailSender = sender.getIfAvailable();
        var from = properties.mail().from();
        if (mailSender == null || from == null || from.isBlank())
            throw ApiException.badRequest("error.mailNotConfigured");
        var message = new SimpleMailMessage();
        message.setFrom(from);
        message.setTo(request.to().toArray(String[]::new));
        if (!request.cc().isEmpty()) message.setCc(request.cc().toArray(String[]::new));
        message.setSubject(request.subject());
        message.setText(request.text());
        try {
            // 连接失败等其他 MailException 按 maxAttempts 重试
            mailSender.send(message);
        } catch (MailParseException e) {
            throw ApiException.badRequest("error.mailAddressInvalid"); // 地址格式错误：重试也不会成功
        }
        ctx.message("job.mail.sent", String.join(", ", request.to()));
    }
}
