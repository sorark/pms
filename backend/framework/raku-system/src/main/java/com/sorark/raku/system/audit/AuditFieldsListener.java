package com.sorark.raku.system.audit;

import java.lang.reflect.Field;
import java.time.Instant;
import java.util.HashSet;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import org.hibernate.annotations.OptimisticLock;
import org.hibernate.collection.spi.PersistentCollection;
import org.hibernate.event.spi.PreUpdateEvent;
import org.hibernate.event.spi.PreUpdateEventListener;

/**
 * 修改 {@link AuditableEntity} 时更新 updatedAt / updatedBy。只有不参与乐观锁的字段（{@code @OptimisticLock(excluded =
 * true)}，如最后登录时间、登录失败次数）变化时不更新，与「是否算他人修改」的判断一致。
 */
public class AuditFieldsListener implements PreUpdateEventListener {

    private static final Set<String> SELF = Set.of("version", "updatedAt", "updatedBy");

    private final Map<Class<?>, Set<String>> excluded = new ConcurrentHashMap<>();

    @Override
    public boolean onPreUpdate(PreUpdateEvent event) {
        if (!(event.getEntity() instanceof AuditableEntity entity)) return false;
        var names = event.getPersister().getPropertyNames();
        var state = event.getState();
        if (!changed(entity.getClass(), names, event.getOldState(), state)) return false;

        var now = Instant.now();
        var user = AuditContext.currentUserId();
        entity.markUpdated(now, user);
        // 实体字段和本次写入的值都要改（UPDATE 语句用的是 state）
        for (int i = 0; i < names.length; i++) {
            if (names[i].equals("updatedAt")) state[i] = now;
            else if (names[i].equals("updatedBy")) state[i] = user;
        }
        return false;
    }

    private boolean changed(Class<?> type, String[] names, Object[] oldState, Object[] state) {
        if (oldState == null) return true;
        var skip = excluded.computeIfAbsent(type, AuditFieldsListener::excludedFields);
        for (int i = 0; i < names.length; i++) {
            if (skip.contains(names[i])) continue;
            if (state[i] instanceof PersistentCollection<?> c) {
                // 集合被整体替换（新实例）或元素有增删
                if (c != oldState[i] || c.isDirty()) return true;
            } else if (!Objects.equals(oldState[i], state[i])) {
                return true;
            }
        }
        return false;
    }

    private static Set<String> excludedFields(Class<?> type) {
        var out = new HashSet<>(SELF);
        for (Class<?> c = type; c != null && c != Object.class; c = c.getSuperclass()) {
            for (Field f : c.getDeclaredFields()) {
                var lock = f.getAnnotation(OptimisticLock.class);
                if (lock != null && lock.excluded()) out.add(f.getName());
            }
        }
        return Set.copyOf(out);
    }
}
