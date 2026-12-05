package com.sorark.raku.system.user;

import com.sorark.raku.system.role.AssignedRole;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;

public final class UserDtos {

    private UserDtos() {}

    public record UserResponse(
            UUID id,
            String username,
            String name,
            @Schema(nullable = true) String email,
            @Schema(nullable = true) String phone,
            /** 手动分配的角色（编辑表单中修改） */
            List<UUID> roleIds,
            /** 由 RoleSource 自动分配的角色（只读，显示来源） */
            List<AssignedRole> autoRoles,
            UserStatus status,
            boolean locked,
            @Schema(nullable = true) Instant lastLoginAt,
            long version,
            Instant createdAt,
            @Schema(nullable = true) String createdByName,
            Instant updatedAt,
            @Schema(nullable = true) String updatedByName) {

        static UserResponse from(SysUser u, List<AssignedRole> autoRoles, Instant now, UserNames.Lookup names) {
            return new UserResponse(
                    u.getId(),
                    u.getUsername(),
                    u.getName(),
                    u.getEmail(),
                    u.getPhone(),
                    u.getRoleIds().stream().sorted().toList(),
                    autoRoles,
                    u.getStatus(),
                    u.isLocked(now),
                    u.getLastLoginAt(),
                    u.getVersion(),
                    u.getCreatedAt(),
                    names.name(u.getCreatedBy()),
                    u.getUpdatedAt(),
                    names.name(u.getUpdatedBy()));
        }
    }

    public record UserCreateRequest(
            @NotBlank(message = "{validation.required}")
            @Size(min = 3, max = 50, message = "{validation.size}")
            @Pattern(regexp = "[A-Za-z0-9_.@-]+", message = "{validation.username}")
            String username,

            @NotBlank(message = "{validation.required}") String password,

            @NotBlank(message = "{validation.required}") @Size(max = 50, message = "{validation.size}")
            String name,

            @Schema(nullable = true) @Email(message = "{validation.email}")
            String email,

            @Schema(nullable = true) @Size(max = 30, message = "{validation.size}")
            String phone,

            @NotNull(message = "{validation.required}") Set<UUID> roleIds,
            @NotNull(message = "{validation.required}") UserStatus status) {}

    /** 编辑时不改登录名和密码（重置密码有单独接口） */
    public record UserUpdateRequest(
            @NotBlank(message = "{validation.required}") @Size(max = 50, message = "{validation.size}")
            String name,

            @Schema(nullable = true) @Email(message = "{validation.email}")
            String email,

            @Schema(nullable = true) @Size(max = 30, message = "{validation.size}")
            String phone,

            @NotNull(message = "{validation.required}") Set<UUID> roleIds,
            @NotNull(message = "{validation.required}") UserStatus status,
            /** 读取时的版本号（乐观锁） */
            @NotNull(message = "{validation.required}") Long version) {}

    public record PasswordResetRequest(
            @NotBlank(message = "{validation.required}") String password) {}

    /**
     * 列表查询参数。
     *
     * @param page 从 1 开始
     * @param sort 形如 createdAt.desc / username.asc
     */
    public record UserQuery(Integer page, Integer pageSize, String keyword, String status, UUID roleId, String sort) {}

    /** 选择用户的下拉框选项（可搜索下拉框的远程搜索） */
    public record UserOption(UUID id, String username, String name) {

        static UserOption from(SysUser u) {
            return new UserOption(u.getId(), u.getUsername(), u.getName());
        }
    }

    /**
     * 用户选项查询：keyword 按账号或姓名模糊匹配启用中的用户；ids 按 ID 取（用于回显已选的值，不限状态，已删除的用户也返回）。
     * 两者都不传时返回启用中的前 limit 个用户。
     */
    public record UserOptionQuery(String keyword, List<UUID> ids, Integer limit) {}
}
