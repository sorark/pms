package com.sorark.raku.system.auth;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import java.util.List;
import java.util.UUID;

/** 登录相关结构，与前端框架 core/types/auth.ts 约定一致。 */
public final class AuthDtos {

    private AuthDtos() {}

    public record LoginRequest(
            @NotBlank(message = "{validation.required}") String username,
            @NotBlank(message = "{validation.required}") String password) {}

    public record LoginResponse(String token, CurrentUser user) {}

    /**
     * 当前登录用户。
     *
     * @param roles 角色编码
     * @param permissions 权限码；超级管理员为 ["*"]
     */
    public record CurrentUser(
            UUID id,
            String username,
            String name,
            @Schema(nullable = true) String avatar,
            List<String> roles,
            List<String> permissions) {}

    /** 密码规则（前端按此校验，与后台一致） */
    public record PasswordPolicyResponse(int minLength) {}

    public record PasswordChangeRequest(
            @NotBlank(message = "{validation.required}") String oldPassword,
            @NotBlank(message = "{validation.required}") String newPassword) {}
}
