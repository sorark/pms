package com.sorark.raku.system.audit;

import java.lang.reflect.Field;
import java.math.BigDecimal;
import java.sql.PreparedStatement;
import java.sql.Types;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.hibernate.collection.spi.PersistentCollection;
import org.hibernate.engine.spi.SharedSessionContractImplementor;
import org.hibernate.event.spi.PostCollectionUpdateEvent;
import org.hibernate.event.spi.PostCollectionUpdateEventListener;
import org.hibernate.event.spi.PostDeleteEvent;
import org.hibernate.event.spi.PostDeleteEventListener;
import org.hibernate.event.spi.PostInsertEvent;
import org.hibernate.event.spi.PostInsertEventListener;
import org.hibernate.event.spi.PostUpdateEvent;
import org.hibernate.event.spi.PostUpdateEventListener;
import org.hibernate.persister.entity.EntityPersister;
import tools.jackson.databind.json.JsonMapper;

/**
 * 记录 {@link Audited} 实体的字段级变更。在 Hibernate flush 时通过同一个 JDBC 连接写入 sys.audit_change，
 * 与业务修改同一事务：业务回滚则变更记录一起回滚。
 */
public class EntityChangeListener
        implements PostInsertEventListener,
                PostUpdateEventListener,
                PostDeleteEventListener,
                PostCollectionUpdateEventListener {

    private static final Set<String> ALWAYS_IGNORED =
            Set.of("createdAt", "createdBy", "updatedAt", "updatedBy", "version");

    private final JsonMapper json;
    private final Map<Class<?>, Meta> metas = new ConcurrentHashMap<>();

    public EntityChangeListener(JsonMapper json) {
        this.json = json;
    }

    private record Meta(boolean audited, String type, Set<String> ignored) {}

    private Meta meta(Class<?> type) {
        return metas.computeIfAbsent(type, t -> {
            var a = t.getAnnotation(Audited.class);
            if (a == null) return new Meta(false, null, Set.of());
            var name = a.value().isEmpty()
                    ? Character.toLowerCase(t.getSimpleName().charAt(0))
                            + t.getSimpleName().substring(1)
                    : a.value();
            var ignored = new HashSet<>(ALWAYS_IGNORED);
            for (Class<?> c = t; c != null && c != Object.class; c = c.getSuperclass()) {
                for (Field f : c.getDeclaredFields()) {
                    if (f.isAnnotationPresent(AuditIgnore.class)) ignored.add(f.getName());
                }
            }
            return new Meta(true, name, Set.copyOf(ignored));
        });
    }

    @Override
    public void onPostInsert(PostInsertEvent event) {
        var meta = meta(event.getEntity().getClass());
        if (!meta.audited()) return;
        var changes = diff(meta, event.getPersister().getPropertyNames(), null, event.getState());
        var ctx = AuditContext.current();
        if (ctx != null && ctx.targetId == null) {
            ctx.targetId = String.valueOf(event.getId());
            if (ctx.targetType == null) ctx.targetType = meta.type();
        }
        write(event.getSession(), meta.type(), event.getId(), "CREATE", changes);
    }

    @Override
    public void onPostUpdate(PostUpdateEvent event) {
        var meta = meta(event.getEntity().getClass());
        if (!meta.audited() || event.getOldState() == null) return;
        var changes = diff(meta, event.getPersister().getPropertyNames(), event.getOldState(), event.getState());
        if (!changes.isEmpty()) write(event.getSession(), meta.type(), event.getId(), "UPDATE", changes);
    }

    @Override
    public void onPostDelete(PostDeleteEvent event) {
        var meta = meta(event.getEntity().getClass());
        if (!meta.audited()) return;
        var changes = diff(meta, event.getPersister().getPropertyNames(), event.getDeletedState(), null);
        write(event.getSession(), meta.type(), event.getId(), "DELETE", changes);
    }

    /** 集合字段（如角色的权限、用户的角色）变化 */
    @Override
    public void onPostUpdateCollection(PostCollectionUpdateEvent event) {
        var owner = event.getAffectedOwnerOrNull();
        if (owner == null) return;
        var meta = meta(owner.getClass());
        var role = event.getCollection().getRole();
        var field = role.substring(role.lastIndexOf('.') + 1);
        if (!meta.audited() || meta.ignored().contains(field)) return;
        var oldValue = format(snapshot(event.getCollection()));
        var newValue = format(event.getCollection());
        if (Objects.equals(oldValue, newValue)) return;
        write(
                event.getSession(),
                meta.type(),
                event.getAffectedOwnerIdOrNull(),
                "UPDATE",
                List.of(change(field, oldValue, newValue)));
    }

    @Override
    public boolean requiresPostCommitHandling(EntityPersister persister) {
        return false;
    }

    private List<Map<String, Object>> diff(Meta meta, String[] names, Object[] oldState, Object[] newState) {
        var out = new ArrayList<Map<String, Object>>();
        for (int i = 0; i < names.length; i++) {
            if (meta.ignored().contains(names[i])) continue;
            var o = oldState == null ? null : format(oldState[i]);
            var n = newState == null ? null : format(newState[i]);
            if (!Objects.equals(o, n)) out.add(change(names[i], o, n));
        }
        return out;
    }

    private static Map<String, Object> change(String field, Object oldValue, Object newValue) {
        var m = new LinkedHashMap<String, Object>();
        m.put("field", field);
        m.put("old", oldValue);
        m.put("new", newValue);
        return m;
    }

    private static Collection<?> snapshot(PersistentCollection<?> collection) {
        var snapshot = collection.getStoredSnapshot();
        if (snapshot instanceof Map<?, ?> map) return map.values();
        if (snapshot instanceof Collection<?> c) return c;
        return List.of();
    }

    /** 值统一转为字符串（集合转为排序后的字符串列表），便于比较和展示 */
    static Object format(Object v) {
        if (v == null) return null;
        if (v instanceof PersistentCollection<?> pc && !pc.wasInitialized()) return null;
        if (v instanceof Collection<?> c) {
            return c.stream().map(x -> String.valueOf(format(x))).sorted().toList();
        }
        if (v instanceof Enum<?> e) return e.name().toLowerCase(Locale.ROOT);
        if (v instanceof BigDecimal d) return d.toPlainString();
        return v.toString();
    }

    private void write(
            SharedSessionContractImplementor session, String type, Object id, String operation, List<?> changes) {
        var ctx = AuditContext.current();
        var userId = ctx != null && ctx.userId != null ? ctx.userId : AuditContext.currentUserId();
        var username = ctx != null ? ctx.username : null;
        var logId = ctx != null ? ctx.logId : null;
        var payload = json.writeValueAsString(changes);
        session.doWork(conn -> {
            try (PreparedStatement ps = conn.prepareStatement(
                    "insert into sys.audit_change (log_id, entity_type, entity_id, operation, changes, user_id, username)"
                            + " values (?, ?, ?, ?, ?::jsonb, ?, ?)")) {
                setUuid(ps, 1, logId);
                ps.setString(2, type);
                ps.setString(3, String.valueOf(id));
                ps.setString(4, operation);
                ps.setString(5, payload);
                setUuid(ps, 6, userId);
                ps.setString(7, username);
                ps.executeUpdate();
            }
        });
    }

    private static void setUuid(PreparedStatement ps, int index, UUID value) throws java.sql.SQLException {
        if (value == null) ps.setNull(index, Types.OTHER);
        else ps.setObject(index, value);
    }
}
