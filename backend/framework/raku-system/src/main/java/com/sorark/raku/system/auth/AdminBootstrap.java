package com.sorark.raku.system.auth;

import com.sorark.raku.system.RakuSystemProperties;
import com.sorark.raku.system.role.Role;
import com.sorark.raku.system.role.RoleRepository;
import com.sorark.raku.system.user.PasswordPolicy;
import com.sorark.raku.system.user.SysUser;
import com.sorark.raku.system.user.SysUserRepository;
import com.sorark.raku.system.user.UserStatus;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * 启动时确保内置的超级管理员角色存在；系统中还没有任何用户且配置了
 * raku.system.bootstrap-admin-password 时，创建超级管理员账号 admin。
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class AdminBootstrap implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(AdminBootstrap.class);

    private final RoleRepository roles;
    private final SysUserRepository users;
    private final PasswordPolicy passwordPolicy;
    private final RakuSystemProperties properties;

    public AdminBootstrap(
            RoleRepository roles,
            SysUserRepository users,
            PasswordPolicy passwordPolicy,
            RakuSystemProperties properties) {
        this.roles = roles;
        this.users = users;
        this.passwordPolicy = passwordPolicy;
        this.properties = properties;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        var admin = roles.findByCode(Role.ADMIN_CODE).orElseGet(() -> roles.save(Role.superAdmin("超级管理员")));
        var password = properties.bootstrapAdminPassword();
        if (users.count() > 0 || password == null || password.isBlank()) return;
        var user = new SysUser("admin", passwordPolicy.encode(password), "管理员", UserStatus.ACTIVE);
        user.update(user.getName(), null, null, null, Set.of(admin.getId()), UserStatus.ACTIVE);
        users.save(user);
        log.info("Created super admin account 'admin'. Change its password after first login.");
    }
}
