package com.sorark.raku.system.permission;

import java.util.List;

public final class PermissionDtos {

    private PermissionDtos() {}

    public record Group(String code, String label, List<Permission> permissions) {}

    public record Permission(String code, String label) {}
}
