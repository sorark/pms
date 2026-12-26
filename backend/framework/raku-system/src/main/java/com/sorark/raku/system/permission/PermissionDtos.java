package com.sorark.raku.system.permission;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;

public final class PermissionDtos {

    private PermissionDtos() {}

    /** {@code section} 为分类的名称（没有分类时为 null） */
    public record PermissionGroupResponse(
            String code,
            String label,
            @Schema(nullable = true) String section,
            List<PermissionResponse> permissions) {}

    public record PermissionResponse(String code, String label) {}
}
