package com.sorark.raku.system.audit;

import com.fasterxml.jackson.annotation.JsonProperty;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public final class AuditDtos {

    private AuditDtos() {}

    public record AuditLogResponse(
            UUID id,
            String action,
            @Schema(nullable = true) String targetType,
            @Schema(nullable = true) String targetId,
            @Schema(nullable = true) UUID userId,
            @Schema(nullable = true) String username,
            boolean success,
            @Schema(nullable = true) String errorCode,
            @Schema(nullable = true) String ip,
            int durationMs,
            Instant createdAt) {

        static AuditLogResponse from(AuditLogEntry e) {
            return new AuditLogResponse(
                    e.getId(),
                    e.getAction(),
                    e.getTargetType(),
                    e.getTargetId(),
                    e.getUserId(),
                    e.getUsername(),
                    e.isSuccess(),
                    e.getErrorCode(),
                    e.getIp(),
                    e.getDurationMs(),
                    e.getCreatedAt());
        }
    }

    /**
     * 一个字段的变化。值统一为字符串数组：普通字段为单个元素，集合字段（如角色的权限）为多个元素；
     * 新增时 old 为空，删除时 new 为空。
     */
    public record FieldChange(
            String field,
            @Schema(nullable = true) List<String> old,

            @JsonProperty("new") @Schema(name = "new", nullable = true)
            List<String> newValue) {}

    public record AuditChangeResponse(
            UUID id,
            @Schema(nullable = true) UUID logId,
            String entityType,
            String entityId,

            @Schema(allowableValues = {"create", "update", "delete"})
            String operation,

            List<FieldChange> changes,
            @Schema(nullable = true) UUID userId,
            @Schema(nullable = true) String username,
            Instant createdAt) {}

    /**
     * 操作日志查询。
     *
     * @param keyword 匹配用户名、操作编码、对象 ID
     * @param from 起始日期（含）
     * @param to 结束日期（含）
     */
    public record AuditLogQuery(
            Integer page,
            Integer pageSize,
            String keyword,
            String action,
            String targetType,
            String targetId,
            UUID userId,
            Boolean success,
            LocalDate from,
            LocalDate to,
            String sort) {}
}
