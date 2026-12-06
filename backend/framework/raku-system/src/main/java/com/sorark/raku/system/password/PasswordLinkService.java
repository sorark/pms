package com.sorark.raku.system.password;

import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.system.RakuSystemProperties;
import com.sorark.raku.system.audit.AuditContext;
import com.sorark.raku.system.job.JobOptions;
import com.sorark.raku.system.mail.MailRequest;
import com.sorark.raku.system.mail.MailService;
import com.sorark.raku.system.password.PasswordLinkDtos.Delivery;
import com.sorark.raku.system.password.PasswordLinkDtos.PasswordLinkInfo;
import com.sorark.raku.system.password.PasswordLinkDtos.PasswordLinkResponse;
import com.sorark.raku.system.password.PasswordLinkDtos.Purpose;
import com.sorark.raku.system.user.PasswordPolicy;
import com.sorark.raku.system.user.SysUser;
import com.sorark.raku.system.user.SysUserRepository;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.time.format.DateTimeFormatter;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Locale;
import java.util.UUID;
import org.springframework.context.MessageSource;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 设置密码链接：管理员不设定、也不经手用户的密码。新建用户（还没有密码）发出「邀请」，已有密码的用户发出「重置」，
 * 本人打开链接自己设置密码。链接中的令牌随机生成、只能使用一次、有有效期（raku.system.password-link.*），数据库只保存哈希值。
 *
 * <p>交付方式：有邮箱时邮件发给本人（需要配置发件人与 raku.system.base-url）；没有邮箱时只在画面上显示一次，由管理员转交。
 * 发出新链接后，之前未使用的链接作废。
 */
@Service
@Transactional(readOnly = true)
public class PasswordLinkService {

    /** 前端设置密码画面的路径 */
    public static final String PAGE_PATH = "/set-password";

    private static final SecureRandom RANDOM = new SecureRandom();
    private static final DateTimeFormatter EXPIRES = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm");

    private final PasswordTokenRepository tokens;
    private final SysUserRepository users;
    private final PasswordPolicy passwordPolicy;
    private final MailService mail;
    private final MessageSource messages;
    private final RakuSystemProperties properties;
    private final Clock clock;

    PasswordLinkService(
            PasswordTokenRepository tokens,
            SysUserRepository users,
            PasswordPolicy passwordPolicy,
            MailService mail,
            MessageSource messages,
            RakuSystemProperties properties,
            Clock clock) {
        this.tokens = tokens;
        this.users = users;
        this.passwordPolicy = passwordPolicy;
        this.mail = mail;
        this.messages = messages;
        this.properties = properties;
        this.clock = clock;
    }

    /** 发出链接：还没有密码的用户为邀请，否则为重置 */
    @Transactional
    public PasswordLinkResponse issue(UUID userId, Delivery delivery) {
        var user = users.findById(userId).orElseThrow(() -> ApiException.notFound("error.userNotFound"));
        var purpose = user.getPasswordHash() == null ? PasswordToken.Purpose.INVITE : PasswordToken.Purpose.RESET;
        if (delivery == Delivery.MAIL) {
            if (user.getEmail() == null) throw ApiException.badRequest("error.userEmailMissing");
            if (blank(properties.baseUrl()) || blank(properties.mail().from()))
                throw ApiException.badRequest("error.passwordLinkMailUnavailable");
        }
        var now = clock.instant();
        var ttl = purpose == PasswordToken.Purpose.INVITE
                ? properties.passwordLink().inviteTtl()
                : properties.passwordLink().resetTtl();
        var expiresAt = now.plus(ttl);
        var token = newToken();
        tokens.deleteUnused(user.getId());
        tokens.save(new PasswordToken(user.getId(), purpose, hash(token), now, expiresAt, currentUserId()));
        var url = url(token);
        if (delivery == Delivery.MAIL) {
            sendMail(user, purpose, url, expiresAt);
            return new PasswordLinkResponse(delivery, Purpose.of(purpose), null, user.getEmail(), expiresAt);
        }
        return new PasswordLinkResponse(delivery, Purpose.of(purpose), url, null, expiresAt);
    }

    /** 打开链接时确认令牌，返回账号与姓名 */
    public PasswordLinkInfo verify(String token) {
        var t = valid(token);
        var user =
                users.findById(t.getUserId()).orElseThrow(() -> ApiException.badRequest("error.passwordLinkInvalid"));
        return new PasswordLinkInfo(user.getUsername(), user.getName(), Purpose.of(t.getPurpose()), t.getExpiresAt());
    }

    /** 本人设置密码（密码规则与修改密码相同）。设置后链接失效，登录锁定解除 */
    @Transactional
    public void setPassword(String token, String password) {
        var t = valid(token);
        var user =
                users.findById(t.getUserId()).orElseThrow(() -> ApiException.badRequest("error.passwordLinkInvalid"));
        AuditContext.setActor(user.getId(), user.getUsername());
        AuditContext.setTarget("user", user.getId().toString());
        String encoded;
        try {
            encoded = passwordPolicy.encode(password);
        } catch (ApiException e) {
            throw e.withField("password");
        }
        user.changePassword(encoded);
        t.markUsed(clock.instant());
        tokens.deleteUnused(user.getId());
    }

    private PasswordToken valid(String token) {
        var t = tokens.findByTokenHash(hash(token == null ? "" : token.trim()))
                .orElseThrow(() -> ApiException.badRequest("error.passwordLinkInvalid"));
        if (t.getUsedAt() != null) throw ApiException.badRequest("error.passwordLinkUsed");
        if (!t.getExpiresAt().isAfter(clock.instant())) throw ApiException.badRequest("error.passwordLinkExpired");
        return t;
    }

    private void sendMail(SysUser user, PasswordToken.Purpose purpose, String url, Instant expiresAt) {
        var configured = properties.notification().mailLocale();
        var locale = blank(configured) ? LocaleContextHolder.getLocale() : Locale.forLanguageTag(configured);
        var key = "password.mail." + purpose.name().toLowerCase(Locale.ROOT);
        var expires = EXPIRES.format(expiresAt.atZone(properties.zone()));
        var subject = messages.getMessage(key + ".subject", null, locale);
        var text = messages.getMessage(
                        key + ".text", new Object[] {user.getName(), user.getUsername(), url, expires}, locale)
                + "\n\n"
                + messages.getMessage("notification.mail.footer", null, "", locale);
        mail.send(MailRequest.of(user.getEmail(), subject, text), JobOptions.SYSTEM);
    }

    /** base-url 配置时为完整网址，否则为路径（前端补上当前网址） */
    private String url(String token) {
        var path = PAGE_PATH + "?token=" + token;
        return blank(properties.baseUrl()) ? path : properties.baseUrl().replaceAll("/+$", "") + path;
    }

    /** 256 位随机数（URL 安全的 Base64） */
    private static String newToken() {
        var bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    static String hash(String token) {
        try {
            var digest = MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private static UUID currentUserId() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        try {
            return auth == null ? null : UUID.fromString(auth.getName());
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    private static boolean blank(String s) {
        return s == null || s.isBlank();
    }
}
