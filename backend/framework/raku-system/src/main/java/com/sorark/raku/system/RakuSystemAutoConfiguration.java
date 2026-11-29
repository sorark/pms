package com.sorark.raku.system;

import com.sorark.raku.core.RakuCoreAutoConfiguration;
import com.sorark.raku.security.RakuSecurityAutoConfiguration;
import com.sorark.raku.system.permission.PermissionProvider;
import com.sorark.raku.system.permission.PermissionRegistry;
import com.sorark.raku.system.permission.SystemPermissions;
import com.sorark.raku.system.security.UserAuthorities;
import java.time.Clock;
import java.util.List;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.AutoConfigurationPackage;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.flyway.autoconfigure.FlywayMigrationStrategy;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.DisabledException;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationConverter;

/**
 * 系统管理：登录、用户、角色与权限、部门。业务系统引入 raku-system 即生效。
 *
 * <ul>
 *   <li>表在 PostgreSQL 的 sys schema，由独立的 Flyway（classpath:db/raku-system）在业务系统迁移之前执行
 *   <li>权限码由各模块的 {@link PermissionProvider} Bean 声明；每次请求按数据库中的角色计算权限
 * </ul>
 */
@AutoConfiguration(
        after = RakuCoreAutoConfiguration.class,
        before = RakuSecurityAutoConfiguration.class,
        beforeName = {
            "org.springframework.boot.data.jpa.autoconfigure.DataJpaRepositoriesAutoConfiguration",
            "org.springframework.boot.hibernate.autoconfigure.HibernateJpaAutoConfiguration",
            "org.springframework.boot.flyway.autoconfigure.FlywayAutoConfiguration"
        })
// 让 Spring Boot 的实体扫描和 Repository 扫描包含本模块（不影响业务系统自己的扫描）
@AutoConfigurationPackage(basePackageClasses = RakuSystemAutoConfiguration.class)
@ComponentScan(basePackageClasses = RakuSystemAutoConfiguration.class)
@EnableConfigurationProperties(RakuSystemProperties.class)
public class RakuSystemAutoConfiguration {

    static final String SCHEMA = "sys";
    static final String MIGRATIONS = "classpath:db/raku-system";

    /** 先迁移框架的 sys schema，再迁移业务系统（业务表可以外键引用 sys 中的表） */
    @Bean
    @ConditionalOnMissingBean
    FlywayMigrationStrategy flywayMigrationStrategy() {
        return flyway -> {
            Flyway.configure()
                    .dataSource(flyway.getConfiguration().getDataSource())
                    .schemas(SCHEMA)
                    .createSchemas(true)
                    .locations(MIGRATIONS)
                    .load()
                    .migrate();
            flyway.migrate();
        };
    }

    @Bean
    SystemPermissions systemPermissions() {
        return new SystemPermissions();
    }

    @Bean
    PermissionRegistry permissionRegistry(List<PermissionProvider> providers) {
        return new PermissionRegistry(providers);
    }

    @Bean
    @ConditionalOnMissingBean
    Clock clock() {
        return Clock.systemUTC();
    }

    /** token 只用来识别用户；权限每次按数据库中的角色计算，禁用或调整角色立即生效 */
    @Bean
    @ConditionalOnMissingBean
    JwtAuthenticationConverter jwtAuthenticationConverter(UserAuthorities authorities) {
        var converter = new JwtAuthenticationConverter();
        converter.setJwtGrantedAuthoritiesConverter(jwt -> {
            UUID userId;
            try {
                userId = UUID.fromString(jwt.getSubject());
            } catch (IllegalArgumentException | NullPointerException e) {
                throw new BadCredentialsException("invalid subject");
            }
            var user = authorities.activeUser(userId).orElseThrow(() -> new DisabledException("user unavailable"));
            return authorities.authoritiesOf(user).stream()
                    .<GrantedAuthority>map(SimpleGrantedAuthority::new)
                    .toList();
        });
        return converter;
    }
}
