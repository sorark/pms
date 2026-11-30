package com.sorark.raku.system.audit;

import jakarta.persistence.EntityManagerFactory;
import org.hibernate.engine.spi.SessionFactoryImplementor;
import org.hibernate.event.service.spi.EventListenerRegistry;
import org.hibernate.event.spi.EventType;
import org.springframework.beans.factory.InitializingBean;

/** 把 {@link EntityChangeListener}（字段级变更记录）和 {@link AuditFieldsListener}（更新时间 / 更新人）注册到 Hibernate。 */
public class AuditListenerRegistrar implements InitializingBean {

    private final EntityManagerFactory emf;
    private final EntityChangeListener listener;

    public AuditListenerRegistrar(EntityManagerFactory emf, EntityChangeListener listener) {
        this.emf = emf;
        this.listener = listener;
    }

    @Override
    public void afterPropertiesSet() {
        var registry = emf.unwrap(SessionFactoryImplementor.class)
                .getServiceRegistry()
                .requireService(EventListenerRegistry.class);
        registry.appendListeners(EventType.POST_INSERT, listener);
        registry.appendListeners(EventType.POST_UPDATE, listener);
        registry.appendListeners(EventType.POST_DELETE, listener);
        registry.appendListeners(EventType.POST_COLLECTION_UPDATE, listener);
        registry.appendListeners(EventType.PRE_UPDATE, new AuditFieldsListener());
    }
}
