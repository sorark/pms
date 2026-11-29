package com.sorark.raku.system.audit;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * 标注在 Controller 方法上：调用后记录一条操作日志（谁、何时、做了什么、对象、IP、成功与否、耗时）。
 *
 * <pre>{@code
 * @PutMapping("/{id}")
 * @AuditLog(value = "customer.update", target = "customer")
 * public CustomerResponse update(@PathVariable UUID id, ...) { ... }
 * }</pre>
 *
 * 对象 ID 取路径变量 {@code id}；新建时取本次请求中第一个被新增的 {@link Audited} 实体的 ID。
 */
@Target(ElementType.METHOD)
@Retention(RetentionPolicy.RUNTIME)
@Documented
public @interface AuditLog {

    /** 操作编码：{@code 模块.动作}，如 customer.create、customer.update、customer.delete */
    String value();

    /** 操作对象类型，通常与 {@link Audited#value()} 一致 */
    String target() default "";
}
