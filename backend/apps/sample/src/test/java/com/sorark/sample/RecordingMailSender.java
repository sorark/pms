package com.sorark.sample;

import jakarta.mail.MessagingException;
import jakarta.mail.internet.MimeMessage;
import java.util.ArrayList;
import java.util.List;
import org.springframework.mail.MailException;
import org.springframework.mail.MailSendException;
import org.springframework.mail.javamail.JavaMailSenderImpl;

/** 测试用：不连接 SMTP，记录发送的邮件；可指定接下来几次发送失败。 */
public class RecordingMailSender extends JavaMailSenderImpl {

    public final List<MimeMessage> sent = new ArrayList<>();
    private int failures;

    public void failNext(int times) {
        failures = times;
    }

    public void reset() {
        sent.clear();
        failures = 0;
    }

    @Override
    protected void doSend(MimeMessage[] messages, Object[] originals) throws MailException {
        if (failures > 0) {
            failures--;
            throw new MailSendException("connection refused (test)");
        }
        for (var m : messages) {
            try {
                m.saveChanges();
            } catch (MessagingException e) {
                throw new MailSendException("invalid", e);
            }
            sent.add(m);
        }
    }
}
