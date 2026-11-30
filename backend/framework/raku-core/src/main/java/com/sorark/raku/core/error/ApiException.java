package com.sorark.raku.core.error;

import org.springframework.http.HttpStatus;

/**
 * 业务异常：code 同时是 messages*.properties 中的消息 key，按请求语言翻译后返回。
 *
 * <p>错误属于某个输入项时用 {@link #withField(String)} 指定字段，响应中会带上 {@code fieldErrors}，
 * 前端表单把信息显示在该字段下（而不是弹出提示）：
 *
 * <pre>{@code
 * if (!depts.existsById(r.deptId())) throw ApiException.badRequest("error.deptNotFound").withField("deptId");
 * }</pre>
 */
public class ApiException extends RuntimeException {

    private final HttpStatus status;
    private final String code;
    private final transient Object[] args;
    private final String field;

    public ApiException(HttpStatus status, String code, Object... args) {
        this(status, code, null, args);
    }

    private ApiException(HttpStatus status, String code, String field, Object... args) {
        super(code);
        this.status = status;
        this.code = code;
        this.field = field;
        this.args = args;
    }

    /**
     * 指定错误所属的输入项（请求 JSON 中的字段名，嵌套时如 {@code items[0].deptId}，与 @Valid 的写法一致）。
     * 状态码和信息不变。
     */
    public ApiException withField(String field) {
        return new ApiException(status, code, field, args);
    }

    public static ApiException notFound(String code) {
        return new ApiException(HttpStatus.NOT_FOUND, code);
    }

    public static ApiException conflict(String code) {
        return new ApiException(HttpStatus.CONFLICT, code);
    }

    public static ApiException badRequest(String code) {
        return new ApiException(HttpStatus.BAD_REQUEST, code);
    }

    public HttpStatus status() {
        return status;
    }

    public String code() {
        return code;
    }

    public Object[] args() {
        return args;
    }

    /** 错误所属的输入项，未指定时为 null */
    public String field() {
        return field;
    }
}
