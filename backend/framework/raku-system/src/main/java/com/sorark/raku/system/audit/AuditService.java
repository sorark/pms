package com.sorark.raku.system.audit;

import com.sorark.raku.core.api.PageResult;
import com.sorark.raku.core.api.Pageables;
import com.sorark.raku.system.RakuSystemProperties;
import com.sorark.raku.system.audit.AuditDtos.AuditChangeResponse;
import com.sorark.raku.system.audit.AuditDtos.AuditLogQuery;
import com.sorark.raku.system.audit.AuditDtos.AuditLogResponse;
import com.sorark.raku.system.audit.AuditDtos.FieldChange;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

@Service
@Transactional(readOnly = true)
public class AuditService {

    private static final Set<String> SORTABLE = Set.of("createdAt", "durationMs");
    private static final TypeReference<List<Map<String, Object>>> CHANGES = new TypeReference<>() {};

    private final AuditLogRepository logs;
    private final AuditChangeRepository changes;
    private final JsonMapper json;
    private final RakuSystemProperties properties;

    AuditService(
            AuditLogRepository logs, AuditChangeRepository changes, JsonMapper json, RakuSystemProperties properties) {
        this.logs = logs;
        this.changes = changes;
        this.json = json;
        this.properties = properties;
    }

    public PageResult<AuditLogResponse> list(AuditLogQuery q) {
        var pageable = Pageables.of(q.page(), q.pageSize(), q.sort(), SORTABLE);
        return PageResult.of(logs.findAll(spec(q), pageable), AuditLogResponse::from);
    }

    /** 某次操作产生的字段变更 */
    public List<AuditChangeResponse> changesOfLog(UUID logId) {
        return changes.findByLogIdOrderByCreatedAtAsc(logId).stream()
                .map(this::toResponse)
                .toList();
    }

    /** 某条数据的修改历史（新的在前） */
    public List<AuditChangeResponse> history(String entityType, String entityId) {
        return changes.findByEntityTypeAndEntityIdOrderByCreatedAtDesc(entityType, entityId).stream()
                .map(this::toResponse)
                .toList();
    }

    private AuditChangeResponse toResponse(AuditChangeEntry e) {
        var fields = json.readValue(e.getChanges(), CHANGES).stream()
                .map(m -> new FieldChange((String) m.get("field"), values(m.get("old")), values(m.get("new"))))
                .toList();
        return new AuditChangeResponse(
                e.getId(),
                e.getLogId(),
                e.getEntityType(),
                e.getEntityId(),
                e.getOperation().toLowerCase(Locale.ROOT),
                fields,
                e.getUserId(),
                e.getUsername(),
                e.getCreatedAt());
    }

    private Specification<AuditLogEntry> spec(AuditLogQuery q) {
        var specs = new ArrayList<Specification<AuditLogEntry>>();
        if (q.keyword() != null && !q.keyword().isBlank()) {
            var like = "%" + q.keyword().trim().toLowerCase(Locale.ROOT) + "%";
            specs.add((root, query, cb) -> cb.or(
                    cb.like(cb.lower(root.get("username")), like),
                    cb.like(cb.lower(root.get("action")), like),
                    cb.like(cb.lower(root.get("targetId")), like)));
        }
        if (notBlank(q.action())) specs.add((root, query, cb) -> cb.equal(root.get("action"), q.action()));
        if (notBlank(q.targetType())) specs.add((root, query, cb) -> cb.equal(root.get("targetType"), q.targetType()));
        if (notBlank(q.targetId())) specs.add((root, query, cb) -> cb.equal(root.get("targetId"), q.targetId()));
        if (q.userId() != null) specs.add((root, query, cb) -> cb.equal(root.get("userId"), q.userId()));
        if (q.success() != null) specs.add((root, query, cb) -> cb.equal(root.get("success"), q.success()));
        var zone = properties.zone();
        if (q.from() != null) {
            var from = q.from().atStartOfDay(zone).toInstant();
            specs.add((root, query, cb) -> cb.greaterThanOrEqualTo(root.get("createdAt"), from));
        }
        if (q.to() != null) {
            var to = q.to().plusDays(1).atStartOfDay(zone).toInstant();
            specs.add((root, query, cb) -> cb.lessThan(root.get("createdAt"), to));
        }
        return Specification.allOf(specs);
    }

    /** 单个值转为单元素列表，集合保持为列表 */
    private static List<String> values(Object v) {
        if (v == null) return null;
        if (v instanceof List<?> list) return list.stream().map(String::valueOf).toList();
        return List.of(String.valueOf(v));
    }

    private static boolean notBlank(String s) {
        return s != null && !s.isBlank();
    }
}
