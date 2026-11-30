package com.sorark.raku.core.error;

import com.sorark.raku.core.api.ErrorResponse;
import com.sorark.raku.core.i18n.Messages;
import java.util.LinkedHashMap;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.ServletRequestBindingException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.RequestAttributes;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

/** 把异常统一转换为本地化的 ErrorResponse（code 即 messages 中的 key）。 */
@RestControllerAdvice
@Order(Ordered.LOWEST_PRECEDENCE)
public class GlobalExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);

    private final Messages messages;

    public GlobalExceptionHandler(Messages messages) {
        this.messages = messages;
    }

    @ExceptionHandler(ApiException.class)
    ResponseEntity<ErrorResponse> handleApi(ApiException e) {
        if (e.field() == null) return respond(e.status(), e.code(), e.args());
        remember(e.code());
        var message = messages.get(e.code(), e.args());
        return ResponseEntity.status(e.status()).body(new ErrorResponse(message, e.code(), Map.of(e.field(), message)));
    }

    /** @Valid 校验失败：message 取第一个错误，fieldErrors 列出所有字段 */
    @ExceptionHandler(MethodArgumentNotValidException.class)
    ResponseEntity<ErrorResponse> handleValidation(MethodArgumentNotValidException e) {
        var fieldErrors = new LinkedHashMap<String, String>();
        e.getBindingResult()
                .getFieldErrors()
                .forEach(f -> fieldErrors.putIfAbsent(f.getField(), f.getDefaultMessage()));
        var first = fieldErrors.values().stream().findFirst().orElse(messages.get("error.validation"));
        remember("error.validation");
        return ResponseEntity.badRequest().body(new ErrorResponse(first, "error.validation", fieldErrors));
    }

    @ExceptionHandler({
        HttpMessageNotReadableException.class,
        MethodArgumentTypeMismatchException.class,
        ServletRequestBindingException.class
    })
    ResponseEntity<ErrorResponse> handleBadRequest(Exception e) {
        return respond(HttpStatus.BAD_REQUEST, "error.badRequest");
    }

    /** 数据库层的乐观锁冲突（两个请求几乎同时保存同一条数据） */
    @ExceptionHandler(OptimisticLockingFailureException.class)
    ResponseEntity<ErrorResponse> handleOptimisticLock(OptimisticLockingFailureException e) {
        return respond(HttpStatus.CONFLICT, OptimisticLock.ERROR_CODE);
    }

    @ExceptionHandler(MaxUploadSizeExceededException.class)
    ResponseEntity<ErrorResponse> handleTooLarge(MaxUploadSizeExceededException e) {
        return respond(HttpStatus.CONTENT_TOO_LARGE, "error.payloadTooLarge");
    }

    @ExceptionHandler(NoResourceFoundException.class)
    ResponseEntity<ErrorResponse> handleNotFound(NoResourceFoundException e) {
        return respond(HttpStatus.NOT_FOUND, "error.badRequest");
    }

    @ExceptionHandler(Exception.class)
    ResponseEntity<ErrorResponse> handleUnknown(Exception e) {
        log.error("Unhandled exception", e);
        return respond(HttpStatus.INTERNAL_SERVER_ERROR, "error.internal");
    }

    private ResponseEntity<ErrorResponse> respond(HttpStatus status, String code, Object... args) {
        remember(code);
        return ResponseEntity.status(status).body(new ErrorResponse(messages.get(code, args), code));
    }

    /** 把错误码记到当前请求上，供操作日志等使用 */
    private static void remember(String code) {
        var attrs = RequestContextHolder.getRequestAttributes();
        if (attrs != null) attrs.setAttribute(ErrorResponse.CODE_ATTRIBUTE, code, RequestAttributes.SCOPE_REQUEST);
    }
}
