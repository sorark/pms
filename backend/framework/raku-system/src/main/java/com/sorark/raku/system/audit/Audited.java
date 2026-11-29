package com.sorark.raku.system.audit;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * 标注在 JPA 实体上：新增、修改、删除时自动记录字段级变更（修改前后的值），与业务修改在同一事务中写入。
 * 不需要记录的字段（密码、计数器等）加 {@link AuditIgnore}。
 */
@Target(ElementType.TYPE)
@Retention(RetentionPolicy.RUNTIME)
@Documented
public @interface Audited {

    /** 对象类型，如 customer、budget；默认为类名首字母小写 */
    String value() default "";
}
