package com.sorark.raku.system.password;

import com.sorark.raku.system.audit.AuditLog;
import com.sorark.raku.system.password.PasswordLinkDtos.PasswordLinkInfo;
import com.sorark.raku.system.password.PasswordLinkDtos.PasswordLinkRequest;
import com.sorark.raku.system.password.PasswordLinkDtos.PasswordLinkResponse;
import com.sorark.raku.system.password.PasswordLinkDtos.PasswordSetRequest;
import com.sorark.raku.system.password.PasswordLinkDtos.PasswordTokenRequest;
import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * 设置密码链接。发出链接需要用户编辑权限；确认与设置不需要登录（令牌即凭证），令牌放在请求体中，不出现在访问日志的 URL 里。
 */
@RestController
public class PasswordLinkController {

    private final PasswordLinkService service;

    PasswordLinkController(PasswordLinkService service) {
        this.service = service;
    }

    /** 发出邀请（还没有密码）或重置链接。delivery = mail：邮件发给本人；link：返回链接由管理员转交 */
    @PostMapping("/api/system/users/{id}/password-link")
    @PreAuthorize("hasAuthority('system:user:edit')")
    @AuditLog(value = "user.passwordLink", target = "user")
    public PasswordLinkResponse issue(@PathVariable UUID id, @Valid @RequestBody PasswordLinkRequest request) {
        return service.issue(id, request.delivery());
    }

    /** 打开链接：确认有效并返回账号、姓名 */
    @PostMapping("/api/auth/password-link/verify")
    public PasswordLinkInfo verify(@Valid @RequestBody PasswordTokenRequest request) {
        return service.verify(request.token());
    }

    /** 本人设置密码 */
    @PostMapping("/api/auth/password-link")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @AuditLog(value = "auth.setPassword", target = "user")
    public void setPassword(@Valid @RequestBody PasswordSetRequest request) {
        service.setPassword(request.token(), request.password());
    }
}
