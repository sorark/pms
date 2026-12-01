package com.sorark.pms.dept;

import com.sorark.raku.system.user.UserNames;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.UUID;

/** 部署接口的请求 / 响应，字段与前端 types/dept.ts 对齐。 */
public final class DeptDtos {

    private DeptDtos() {}

    /** 部署（扁平列表，前端按 parentId 组装成树） */
    public record DeptResponse(
            UUID id,
            @Schema(nullable = true) UUID parentId,
            String code,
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
                    d.getCode(),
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

            @NotBlank(message = "{validation.required}")
            @Size(max = 20, message = "{validation.size}")
            @Pattern(regexp = "[A-Za-z0-9_-]+", message = "{validation.codeFormat}")
            String code,

            @NotBlank(message = "{validation.required}") @Size(max = 50, message = "{validation.size}")
            String name,

            @Schema(requiredMode = Schema.RequiredMode.REQUIRED)
            @Min(value = 0, message = "{validation.range}")
            @Max(value = 9999, message = "{validation.range}")
            int sort,

            /** 编辑时必填：读取时的版本号（乐观锁）；新建时为空 */
            @Schema(nullable = true) Long version) {

        DeptRequest normalized() {
            return new DeptRequest(parentId, code.trim(), name.trim(), sort, version);
        }
    }
}
