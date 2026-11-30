package com.sorark.raku.system.dept;

import com.sorark.raku.system.user.UserNames;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.UUID;

public final class DeptDtos {

    private DeptDtos() {}

    /** 部门（扁平列表，前端按 parentId 组装成树） */
    public record DeptResponse(
            UUID id,
            @Schema(nullable = true) UUID parentId,
            String name,
            int sort,
            long version,
            Instant createdAt,
            @Schema(nullable = true) String createdByName,
            Instant updatedAt,
            @Schema(nullable = true) String updatedByName) {

        static DeptResponse from(Dept d, UserNames.Lookup names) {
            return new DeptResponse(
                    d.getId(),
                    d.getParentId(),
                    d.getName(),
                    d.getSort(),
                    d.getVersion(),
                    d.getCreatedAt(),
                    names.name(d.getCreatedBy()),
                    d.getUpdatedAt(),
                    names.name(d.getUpdatedBy()));
        }
    }

    public record DeptRequest(
            @Schema(nullable = true) UUID parentId,

            @NotBlank(message = "{validation.required}") @Size(max = 50, message = "{validation.size}")
            String name,

            int sort,
            /** 编辑时必填：读取时的版本号（乐观锁）；新建时为空 */
            @Schema(nullable = true) Long version) {}
}
