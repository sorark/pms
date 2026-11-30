package com.sorark.raku.system.role;

import com.sorark.raku.system.user.UserNames;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;

public final class RoleDtos {

    private RoleDtos() {}

    public record RoleResponse(
            UUID id,
            String code,
            String name,
            @Schema(nullable = true) String description,
            boolean builtIn,
            List<String> permissions,
            long version,
            Instant createdAt,
            @Schema(nullable = true) String createdByName,
            Instant updatedAt,
            @Schema(nullable = true) String updatedByName) {

        static RoleResponse from(Role r, UserNames.Lookup names) {
            return new RoleResponse(
                    r.getId(),
                    r.getCode(),
                    r.getName(),
                    r.getDescription(),
                    r.isBuiltIn(),
                    r.getPermissions().stream().sorted().toList(),
                    r.getVersion(),
                    r.getCreatedAt(),
                    names.name(r.getCreatedBy()),
                    r.getUpdatedAt(),
                    names.name(r.getUpdatedBy()));
        }
    }

    public record RoleCreateRequest(
            @NotBlank(message = "{validation.required}")
            @Size(max = 50, message = "{validation.size}")
            @Pattern(regexp = "[a-z][a-z0-9_-]*", message = "{validation.code}")
            String code,

            @NotBlank(message = "{validation.required}") @Size(max = 50, message = "{validation.size}")
            String name,

            @Schema(nullable = true) @Size(max = 200, message = "{validation.size}")
            String description,

            @NotNull(message = "{validation.required}") Set<String> permissions) {}

    /** 编辑时角色编码不可改（代码中可能引用） */
    public record RoleUpdateRequest(
            @NotBlank(message = "{validation.required}") @Size(max = 50, message = "{validation.size}")
            String name,

            @Schema(nullable = true) @Size(max = 200, message = "{validation.size}")
            String description,

            @NotNull(message = "{validation.required}") Set<String> permissions,
            /** 读取时的版本号（乐观锁） */
            @NotNull(message = "{validation.required}") Long version) {}
}
