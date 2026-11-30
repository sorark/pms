package com.sorark.raku.system.user;

import com.sorark.raku.system.audit.AuditableEntity;
import java.util.Collection;
import java.util.HashSet;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * 按用户 ID 批量取姓名，用于接口返回创建人 / 更新人姓名。已删除的用户也能取到（历史记录要显示当时的人）。
 *
 * <pre>{@code
 * var page = repository.findAll(spec, pageable);
 * var names = userNames.of(page.getContent());
 * return PageResult.of(page, c -> CustomerResponse.from(c, names));
 * }</pre>
 */
@Component
public class UserNames {

    private final JdbcClient jdbc;

    public UserNames(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** 实体的创建人、更新人姓名 */
    public Lookup of(Collection<? extends AuditableEntity> entities) {
        var ids = new HashSet<UUID>();
        for (var e : entities) {
            if (e.getCreatedBy() != null) ids.add(e.getCreatedBy());
            if (e.getUpdatedBy() != null) ids.add(e.getUpdatedBy());
        }
        return ofIds(ids);
    }

    public Lookup of(AuditableEntity entity) {
        return of(java.util.List.of(entity));
    }

    public Lookup ofIds(Collection<UUID> ids) {
        var nonNull = ids.stream().filter(Objects::nonNull).collect(Collectors.toSet());
        if (nonNull.isEmpty()) return new Lookup(Map.of());
        // 有意不加 deleted_at is null：已删除用户的姓名也要显示
        var names = jdbc
                .sql("select id, name from sys.app_user where id in (:ids)")
                .param("ids", nonNull)
                .query((rs, i) -> Map.entry(rs.getObject("id", UUID.class), rs.getString("name")))
                .list()
                .stream()
                .collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue));
        return new Lookup(names);
    }

    /** ID → 姓名；ID 为空或找不到时返回 null */
    public record Lookup(Map<UUID, String> names) {
        public String name(UUID id) {
            return id == null ? null : names.get(id);
        }
    }
}
