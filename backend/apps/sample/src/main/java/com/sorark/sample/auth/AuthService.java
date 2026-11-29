package com.sorark.sample.auth;

import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.security.TokenService;
import com.sorark.sample.auth.AuthDtos.CurrentUser;
import com.sorark.sample.auth.AuthDtos.LoginRequest;
import com.sorark.sample.auth.AuthDtos.LoginResponse;
import com.sorark.sample.user.UserRepository;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.InsufficientAuthenticationException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class AuthService {

    private final UserRepository users;
    private final PasswordEncoder passwordEncoder;
    private final TokenService tokenService;

    public AuthService(UserRepository users, PasswordEncoder passwordEncoder, TokenService tokenService) {
        this.users = users;
        this.passwordEncoder = passwordEncoder;
        this.tokenService = tokenService;
    }

    public LoginResponse login(LoginRequest request) {
        var user = users.findByUsername(request.username().trim())
                .filter(u -> u.getPasswordHash() != null)
                .filter(u -> passwordEncoder.matches(request.password(), u.getPasswordHash()))
                // 不区分“用户不存在”和“密码错误”，避免账号枚举
                .orElseThrow(() -> ApiException.badRequest("error.badCredentials"));
        if (!user.isActive()) throw new ApiException(HttpStatus.FORBIDDEN, "error.accountDisabled");
        return new LoginResponse(
                tokenService.issue(user.getId().toString(), Permissions.of(user.getRole())), CurrentUser.from(user));
    }

    /** token 有效但账号已删除或被禁用时视为未登录 */
    public CurrentUser me(UUID userId) {
        return users.findById(userId)
                .filter(u -> u.isActive())
                .map(CurrentUser::from)
                .orElseThrow(() -> new InsufficientAuthenticationException("user unavailable"));
    }
}
