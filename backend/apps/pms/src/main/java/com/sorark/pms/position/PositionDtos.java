package com.sorark.pms.position;

import com.sorark.raku.system.user.UserNames;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.UUID;

/** 役職接口的请求 / 响应，字段与前端 types/position.ts 对齐。 */
public final class PositionDtos {

    private PositionDtos() {}

    public record PositionResponse(
            UUID id,
            String code,
            String name,
            int sort,
            long version,
            Instant createdAt,
            @Schema(nullable = true) String createdByName,
            Instant updatedAt,
            @Schema(nullable = true) String updatedByName) {

        static PositionResponse from(Position p, UserNames.Lookup names) {
            return new PositionResponse(
                    p.getId(),
                    p.getCode(),
                    p.getName(),
                    p.getSort(),
                    p.getVersion(),
                    p.getCreatedAt(),
                    names.name(p.getCreatedBy()),
                    p.getUpdatedAt(),
                    names.name(p.getUpdatedBy()));
        }
    }

    public record PositionRequest(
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

        PositionRequest normalized() {
            return new PositionRequest(code.trim(), name.trim(), sort, version);
        }
    }
}
