package com.sorark.sample.user;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.UUID;

/** 用户接口的请求 / 响应结构，字段与前端 types/user.ts 对齐。 */
public final class UserDtos {

    private UserDtos() {}

    public record UserResponse(
            UUID id, String name, String email, UserRole role, UserStatus status, Instant createdAt) {

        static UserResponse from(User u) {
            return new UserResponse(u.getId(), u.getName(), u.getEmail(), u.getRole(), u.getStatus(), u.getCreatedAt());
        }
    }

    /** 新建 / 编辑。校验规则与前端 userFormSchema 保持一致 */
    public record UserRequest(
            @NotBlank(message = "{validation.required}") @Size(min = 2, max = 20, message = "{validation.size}")
            String name,

            @NotBlank(message = "{validation.required}") @Email(message = "{validation.email}")
            String email,

            @NotNull(message = "{validation.required}") UserRole role,
            @NotNull(message = "{validation.required}") UserStatus status) {

        UserRequest normalized() {
            return new UserRequest(name.trim(), email.trim(), role, status);
        }
    }

    /**
     * 列表查询参数。
     *
     * @param page 从 1 开始
     * @param sort 形如 createdAt.desc / name.asc
     */
    public record UserQuery(Integer page, Integer pageSize, String keyword, String role, String status, String sort) {}
}
