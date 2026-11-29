package com.sorark.raku.system.auth;

import com.sorark.raku.system.RakuSystemProperties;
import com.sorark.raku.system.audit.AuditLog;
import com.sorark.raku.system.auth.AuthDtos.CurrentUser;
import com.sorark.raku.system.auth.AuthDtos.LoginRequest;
import com.sorark.raku.system.auth.AuthDtos.LoginResponse;
import com.sorark.raku.system.auth.AuthDtos.PasswordChangeRequest;
import com.sorark.raku.system.auth.AuthDtos.PasswordPolicyResponse;
import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final AuthService service;
    private final RakuSystemProperties properties;

    public AuthController(AuthService service, RakuSystemProperties properties) {
        this.service = service;
        this.properties = properties;
    }

    /** 密码规则（raku.system.password-min-length），前端表单据此校验 */
    @GetMapping("/password-policy")
    public PasswordPolicyResponse passwordPolicy() {
        return new PasswordPolicyResponse(properties.passwordMinLength());
    }

    @PostMapping("/login")
    @AuditLog(value = "auth.login", target = "user")
    public LoginResponse login(@Valid @RequestBody LoginRequest request) {
        return service.login(request);
    }

    @GetMapping("/me")
    public CurrentUser me(@AuthenticationPrincipal Jwt jwt) {
        return service.me(UUID.fromString(jwt.getSubject()));
    }

    /** JWT 无状态，服务端无需处理；保留接口便于以后接入 token 黑名单 */
    @PostMapping("/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void logout() {}

    /** 修改自己的密码 */
    @PutMapping("/password")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @AuditLog(value = "auth.changePassword", target = "user")
    public void changePassword(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody PasswordChangeRequest request) {
        service.changePassword(UUID.fromString(jwt.getSubject()), request.oldPassword(), request.newPassword());
    }
}
