package com.sorark.raku.system.password;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.time.Instant;
import java.util.Locale;

/** 设置密码链接的请求 / 响应，与前端框架 system/types.ts 一致。 */
public final class PasswordLinkDtos {

    private PasswordLinkDtos() {}

    /** 交付方式：邮件发给本人 / 在画面上显示链接，由管理员转交 */
    public enum Delivery {
        MAIL,
        LINK;

        @JsonValue
        public String value() {
            return name().toLowerCase(Locale.ROOT);
        }

        @JsonCreator
        public static Delivery from(String value) {
            return valueOf(value.toUpperCase(Locale.ROOT));
        }
    }

    /** 用途：invite 首次设置 / reset 重置 */
    public enum Purpose {
        INVITE,
        RESET;

        @JsonValue
        public String value() {
            return name().toLowerCase(Locale.ROOT);
        }

        static Purpose of(PasswordToken.Purpose p) {
            return valueOf(p.name());
        }
    }

    public record PasswordLinkRequest(
            @NotNull(message = "{validation.required}") Delivery delivery) {}

    /**
     * @param url delivery 为 link 时的链接（只返回这一次）。未配置 raku.system.base-url 时为路径（/set-password?token=…），
     *     由前端补上当前网址
     * @param email delivery 为 mail 时的收件地址
     */
    public record PasswordLinkResponse(
            Delivery delivery,
            Purpose purpose,
            @Schema(nullable = true) String url,
            @Schema(nullable = true) String email,
            Instant expiresAt) {}

    public record PasswordTokenRequest(
            @NotBlank(message = "{validation.required}") String token) {}

    /** 打开链接时显示的内容：登录账号与姓名（本人确认用） */
    public record PasswordLinkInfo(String username, String name, Purpose purpose, Instant expiresAt) {}

    public record PasswordSetRequest(
            @NotBlank(message = "{validation.required}") String token,
            @NotBlank(message = "{validation.required}") String password) {}
}
