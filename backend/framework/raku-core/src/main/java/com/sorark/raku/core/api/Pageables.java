package com.sorark.raku.core.api;

import java.util.Set;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;

/**
 * 把接口约定的分页参数（page 从 1 开始、pageSize、sort=字段.asc|desc）转为 Spring Data 的 Pageable。
 * 排序字段只接受白名单，未指定或不合法时按 createdAt 倒序；始终追加 id 作次级排序，保证分页稳定。
 */
public final class Pageables {

    public static final int DEFAULT_PAGE_SIZE = 10;
    public static final int MAX_PAGE_SIZE = 100;

    private Pageables() {}

    public static Pageable of(Integer page, Integer pageSize, String sort, Set<String> sortable) {
        int p = page == null || page < 1 ? 1 : page;
        int size = pageSize == null || pageSize < 1 ? DEFAULT_PAGE_SIZE : Math.min(pageSize, MAX_PAGE_SIZE);
        return PageRequest.of(p - 1, size, parseSort(sort, sortable));
    }

    static Sort parseSort(String sort, Set<String> sortable) {
        var fallback = Sort.by(Sort.Order.desc("createdAt"), Sort.Order.asc("id"));
        if (sort == null || sort.isBlank()) return fallback;
        var parts = sort.split("\\.");
        if (parts.length != 2 || !sortable.contains(parts[0])) return fallback;
        var order = "desc".equalsIgnoreCase(parts[1]) ? Sort.Order.desc(parts[0]) : Sort.Order.asc(parts[0]);
        return Sort.by(order, Sort.Order.asc("id"));
    }
}
