package com.sorark.raku.core.api;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.Map;

/**
 * 统一错误响应。前端读取 message 展示；code 供程序判断；fieldErrors 为表单字段级错误。
 */
@JsonInclude(JsonInclude.Include.NON_EMPTY)
public record ErrorResponse(String message, String code, Map<String, String> fieldErrors) {

    /** 请求属性：本次请求返回的错误码（操作日志等读取） */
    public static final String CODE_ATTRIBUTE = "raku.errorCode";

    public ErrorResponse(String message, String code) {
        this(message, code, Map.of());
    }
}
