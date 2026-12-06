package com.sorark.raku.ai.tool;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * 不发给 AI 的个人信息。标在 {@link AiTool} 返回的 record 的组件上：
 *
 * <ul>
 *   <li>{@link Kind#NAME}（姓名）：换成代号（如 {@code [[P:3f9a0c1d]]}），AI 只看到代号；
 *       画面显示回答时由前端换回姓名。同一个姓名的代号相同，AI 可以据此区分不同的人
 *   <li>{@link Kind#OMIT}（年龄、出生年月日、口座信息等）：完全不发送
 * </ul>
 *
 * <p>规则：系统中保存的姓名、年龄、出生年月日、口座信息不发给 AI。
 */
@Documented
@Retention(RetentionPolicy.RUNTIME)
@Target({ElementType.RECORD_COMPONENT, ElementType.FIELD, ElementType.METHOD})
public @interface AiSensitive {

    Kind value() default Kind.OMIT;

    enum Kind {
        /** 姓名：换成代号 */
        NAME,
        /** 不发送 */
        OMIT
    }
}
