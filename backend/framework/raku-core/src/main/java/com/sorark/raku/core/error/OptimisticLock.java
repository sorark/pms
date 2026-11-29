package com.sorark.raku.core.error;

import org.springframework.http.HttpStatus;

/**
 * 乐观锁（排他控制）：防止「A、B 同时打开同一条数据编辑，后保存的覆盖先保存的」。
 *
 * <ol>
 *   <li>实体加 {@code @Version private long version;}，响应 DTO 返回 version
 *   <li>前端编辑时把读取到的 version 原样带回（更新请求的 {@code version} 字段）
 *   <li>Service 更新前调用 {@code OptimisticLock.check(request.version(), entity.getVersion())}
 * </ol>
 *
 * 版本不一致时返回 409，错误码 {@value #ERROR_CODE}。两个请求几乎同时保存时，由 JPA 的 {@code @Version}
 * 在数据库层拦截，同样返回该错误码（见 GlobalExceptionHandler）。
 */
public final class OptimisticLock {

    public static final String ERROR_CODE = "error.optimisticLock";

    private OptimisticLock() {}

    /**
     * @param expected 客户端读取时的版本（请求中的 version）
     * @param actual 数据库中的当前版本
     */
    public static void check(Long expected, long actual) {
        if (expected == null) throw ApiException.badRequest("error.versionRequired");
        if (expected != actual) throw new ApiException(HttpStatus.CONFLICT, ERROR_CODE);
    }
}
