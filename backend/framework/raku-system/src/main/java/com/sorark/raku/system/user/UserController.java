package com.sorark.raku.system.user;

import com.sorark.raku.core.api.PageResult;
import com.sorark.raku.system.audit.AuditLog;
import com.sorark.raku.system.user.UserDtos.PasswordResetRequest;
import com.sorark.raku.system.user.UserDtos.UserCreateRequest;
import com.sorark.raku.system.user.UserDtos.UserOption;
import com.sorark.raku.system.user.UserDtos.UserOptionQuery;
import com.sorark.raku.system.user.UserDtos.UserQuery;
import com.sorark.raku.system.user.UserDtos.UserResponse;
import com.sorark.raku.system.user.UserDtos.UserUpdateRequest;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springdoc.core.annotations.ParameterObject;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/system/users")
public class UserController {

    private final UserService service;

    public UserController(UserService service) {
        this.service = service;
    }

    @GetMapping
    @PreAuthorize("hasAuthority('system:user:view')")
    public PageResult<UserResponse> list(@ParameterObject UserQuery query) {
        return service.list(query);
    }

    /**
     * 选择用户用的选项（如业务表单中的「负责人」）。只返回账号和姓名，登录用户即可调用，
     * 不需要用户管理权限。
     */
    @GetMapping("/options")
    @PreAuthorize("isAuthenticated()")
    public List<UserOption> options(@ParameterObject UserOptionQuery query) {
        return service.options(query);
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAuthority('system:user:view')")
    public UserResponse get(@PathVariable UUID id) {
        return service.get(id);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('system:user:edit')")
    @AuditLog(value = "user.create", target = "user")
    public UserResponse create(@Valid @RequestBody UserCreateRequest request) {
        return service.create(request);
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('system:user:edit')")
    @AuditLog(value = "user.update", target = "user")
    public UserResponse update(
            @PathVariable UUID id, @Valid @RequestBody UserUpdateRequest request, @AuthenticationPrincipal Jwt jwt) {
        return service.update(id, request, UUID.fromString(jwt.getSubject()));
    }

    @PutMapping("/{id}/password")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('system:user:edit')")
    @AuditLog(value = "user.resetPassword", target = "user")
    public void resetPassword(@PathVariable UUID id, @Valid @RequestBody PasswordResetRequest request) {
        service.resetPassword(id, request.password());
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('system:user:edit')")
    @AuditLog(value = "user.delete", target = "user")
    public void delete(@PathVariable UUID id, @RequestParam long version, @AuthenticationPrincipal Jwt jwt) {
        service.delete(id, version, UUID.fromString(jwt.getSubject()));
    }
}
