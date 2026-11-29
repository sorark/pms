package com.sorark.raku.system.permission;

import java.util.List;

public final class PermissionDtos {

    private PermissionDtos() {}

    public record PermissionGroupResponse(String code, String label, List<PermissionResponse> permissions) {}

    public record PermissionResponse(String code, String label) {}
}
