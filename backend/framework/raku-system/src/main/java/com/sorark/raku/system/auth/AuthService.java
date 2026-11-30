package com.sorark.raku.system.auth;

import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.security.TokenService;
import com.sorark.raku.system.RakuSystemProperties;
import com.sorark.raku.system.audit.AuditContext;
import com.sorark.raku.system.auth.AuthDtos.CurrentUser;
import com.sorark.raku.system.auth.AuthDtos.LoginRequest;
import com.sorark.raku.system.auth.AuthDtos.LoginResponse;
import com.sorark.raku.system.role.Role;
import com.sorark.raku.system.security.UserAuthorities;
import com.sorark.raku.system.user.PasswordPolicy;
import com.sorark.raku.system.user.SysUser;
import com.sorark.raku.system.user.SysUserRepository;
import java.time.Clock;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.InsufficientAuthenticationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class AuthService {

    private final SysUserRepository users;
    private final UserAuthorities authorities;
    private final PasswordPolicy passwordPolicy;
    private final TokenService tokenService;
    private final RakuSystemProperties properties;
    private final Clock clock;

    public AuthService(
            SysUserRepository users,
            UserAuthorities authorities,
            PasswordPolicy passwordPolicy,
            TokenService tokenService,
            RakuSystemProperties properties,
            Clock clock) {
        this.users = users;
        this.authorities = authorities;
        this.passwordPolicy = passwordPolicy;
        this.tokenService = tokenService;
        this.properties = properties;
        this.clock = clock;
    }

    /** 登录失败也要提交事务（记录失败次数），所以业务异常不回滚 */
    @Transactional(noRollbackFor = ApiException.class)
    public LoginResponse login(LoginRequest request) {
        var now = clock.instant();
        // 不区分“用户不存在”和“密码错误”，避免账号枚举
        var username = request.username().trim();
        AuditContext.setActor(null, username);
        var user = users.findByUsernameIgnoreCase(username)
                .orElseThrow(() -> ApiException.badRequest("error.badCredentials"));
        AuditContext.setActor(user.getId(), user.getUsername());
        AuditContext.setTarget("user", user.getId().toString());
        if (user.isLocked(now)) throw new ApiException(HttpStatus.FORBIDDEN, "error.accountLocked");
        if (!passwordPolicy.matches(request.password(), user.getPasswordHash())) {
            user.loginFailed(properties.maxLoginFailures(), properties.lockDuration(), now);
            throw ApiException.badRequest("error.badCredentials");
        }
        if (!user.isActive()) throw new ApiException(HttpStatus.FORBIDDEN, "error.accountDisabled");
        user.loginSucceeded(now);
        return new LoginResponse(tokenService.issue(user.getId().toString(), List.of()), currentUser(user));
    }

    /** token 有效但账号已删除或被禁用时视为未登录 */
    public CurrentUser me(UUID userId) {
        return authorities
                .activeUser(userId)
                .map(this::currentUser)
                .orElseThrow(() -> new InsufficientAuthenticationException("user unavailable"));
    }

    @Transactional
    public void changePassword(UUID userId, String oldPassword, String newPassword) {
        var user = users.findById(userId).orElseThrow(() -> ApiException.notFound("error.userNotFound"));
        if (!passwordPolicy.matches(oldPassword, user.getPasswordHash())) {
            throw ApiException.badRequest("error.oldPasswordIncorrect").withField("oldPassword");
        }
        user.changePassword(passwordPolicy.encode(newPassword));
    }

    private CurrentUser currentUser(SysUser u) {
        return new CurrentUser(
                u.getId(),
                u.getUsername(),
                u.getName(),
                null,
                authorities.rolesOf(u).stream().map(Role::getCode).sorted().toList(),
                authorities.clientPermissionsOf(u));
    }
}
