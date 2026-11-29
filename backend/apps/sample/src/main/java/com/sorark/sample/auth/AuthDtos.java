package com.sorark.sample.auth;

import com.sorark.sample.user.User;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import java.util.List;
import java.util.UUID;

/** 登录相关结构，字段与前端 types/auth.ts 对齐。 */
public final class AuthDtos {

    private AuthDtos() {}

    public record LoginRequest(
            @NotBlank(message = "{validation.required}") String username,
            @NotBlank(message = "{validation.required}") String password) {}

    public record LoginResponse(String token, CurrentUser user) {}

    public record CurrentUser(
            UUID id,
            String username,
            String name,
            @Schema(nullable = true) String avatar,
            List<String> roles,
            List<String> permissions) {

        static CurrentUser from(User u) {
            return new CurrentUser(
                    u.getId(),
                    u.getUsername(),
                    u.getName(),
                    null,
                    List.of(u.getRole().value()),
                    Permissions.forClient(u.getRole()));
        }
    }
}
