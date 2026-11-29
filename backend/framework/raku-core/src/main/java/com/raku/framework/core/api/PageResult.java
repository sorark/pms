package com.raku.framework.core.api;

import java.util.List;
import java.util.function.Function;
import org.springframework.data.domain.Page;

/** 分页响应，与前端约定一致：page 从 1 开始。 */
public record PageResult<T>(List<T> list, long total, int page, int pageSize) {

    public static <E, T> PageResult<T> of(Page<E> page, Function<E, T> mapper) {
        return new PageResult<>(
                page.getContent().stream().map(mapper).toList(),
                page.getTotalElements(),
                page.getNumber() + 1,
                page.getSize());
    }
}
