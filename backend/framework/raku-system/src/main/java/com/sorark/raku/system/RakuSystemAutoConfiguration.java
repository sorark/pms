package com.sorark.raku.system;

import com.sorark.raku.core.RakuCoreAutoConfiguration;
import com.sorark.raku.security.RakuSecurityAutoConfiguration;
import com.sorark.raku.system.audit.AuditInterceptor;
import com.sorark.raku.system.audit.AuditListenerRegistrar;
import com.sorark.raku.system.audit.AuditWriter;
import com.sorark.raku.system.audit.EntityChangeListener;
import com.sorark.raku.system.file.FileAccessPolicy;
import com.sorark.raku.system.file.FileService;
import com.sorark.raku.system.file.FileStorage;
import com.sorark.raku.system.file.LocalFileStorage;
import com.sorark.raku.system.job.JobHandler;
import com.sorark.raku.system.job.JobScheduler;
import com.sorark.raku.system.job.JobService;
import com.sorark.raku.system.job.JobStore;
import com.sorark.raku.system.job.JobWorker;
import com.sorark.raku.system.notification.NotificationCleanupJob;
import com.sorark.raku.system.permission.PermissionProvider;
import com.sorark.raku.system.permission.PermissionRegistry;
import com.sorark.raku.system.permission.SystemPermissions;
import com.sorark.raku.system.security.UserAuthorities;
import com.sorark.raku.system.user.SysUserRepository;
import jakarta.persistence.EntityManagerFactory;
import jakarta.servlet.MultipartConfigElement;
import java.nio.file.Path;
import java.time.Clock;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.AutoConfigurationPackage;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.flyway.autoconfigure.FlywayMigrationStrategy;
import org.springframework.boot.servlet.MultipartConfigFactory;
import org.springframework.context.MessageSource;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.DisabledException;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationConverter;
import org.springframework.util.unit.DataSize;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import tools.jackson.databind.json.JsonMapper;

/**
 * 系统管理：登录、用户、角色与权限、部门。业务系统引入 raku-system 即生效。
 *
 * <ul>
 *   <li>表在 PostgreSQL 的 sys schema，由独立的 Flyway（classpath:db/raku-system）在业务系统迁移之前执行
 *   <li>权限码由各模块的 {@link PermissionProvider} Bean 声明；每次请求按数据库中的角色计算权限
 *   <li>操作日志（{@code @AuditLog}）与字段级变更（{@code @Audited}）
 *   <li>文件上传：内容存放在 {@link FileStorage}（默认本地磁盘），元数据在 sys.file_object
 *   <li>异步任务：{@link JobHandler} 声明处理，{@link JobService} 提交，{@link JobWorker} 在后台执行
 *   <li>系统内通知：{@code NotificationService.notify}，过期的通知由定时任务删除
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

    // ---------- 操作日志 ----------

    @Bean
    AuditWriter auditWriter(JdbcClient jdbcClient) {
        return new AuditWriter(jdbcClient);
    }

    @Bean
    WebMvcConfigurer rakuAuditWebMvcConfigurer(AuditWriter writer, SysUserRepository users) {
        var interceptor = new AuditInterceptor(writer, users);
        return new WebMvcConfigurer() {
            @Override
            public void addInterceptors(InterceptorRegistry registry) {
                registry.addInterceptor(interceptor).addPathPatterns("/api/**");
            }
        };
    }

    @Bean
    EntityChangeListener entityChangeListener(JsonMapper jsonMapper) {
        return new EntityChangeListener(jsonMapper);
    }

    @Bean
    AuditListenerRegistrar auditListenerRegistrar(EntityManagerFactory emf, EntityChangeListener listener) {
        return new AuditListenerRegistrar(emf, listener);
    }

    // ---------- 文件 ----------

    @Bean
    @ConditionalOnMissingBean
    FileStorage fileStorage(RakuSystemProperties properties) {
        return new LocalFileStorage(Path.of(properties.file().localDir()));
    }

    @Bean
    @ConditionalOnMissingBean
    FileAccessPolicy fileAccessPolicy() {
        return FileAccessPolicy.DEFAULT;
    }

    /** 上传大小上限跟随 raku.system.file.max-size（超出部分由 FileService 返回本地化错误） */
    @Bean
    @ConditionalOnMissingBean
    MultipartConfigElement multipartConfigElement(RakuSystemProperties properties) {
        var factory = new MultipartConfigFactory();
        var limit = DataSize.ofBytes(
                properties.file().maxSize().toBytes() + DataSize.ofMegabytes(1).toBytes());
        factory.setMaxFileSize(limit);
        factory.setMaxRequestSize(limit);
        return factory.createMultipartConfig();
    }

    // ---------- 异步任务 ----------

    @Bean
    JobStore jobStore(JdbcClient jdbcClient) {
        return new JobStore(jdbcClient);
    }

    @Bean
    JobWorker jobWorker(
            List<JobHandler<?>> handlers,
            JobStore store,
            FileService files,
            UserAuthorities authorities,
            MessageSource messageSource,
            JsonMapper jsonMapper,
            RakuSystemProperties properties,
            Clock clock) {
        return new JobWorker(handlers, store, files, authorities, messageSource, jsonMapper, properties, clock);
    }

    @Bean
    JobScheduler jobScheduler(JobService jobs, JobWorker worker, RakuSystemProperties properties, Clock clock) {
        var builtIn = new ArrayList<RakuSystemProperties.Schedule>();
        var cleanup = properties.notification().cleanupCron();
        if (cleanup != null && !cleanup.isBlank() && !"-".equals(cleanup.trim()))
            builtIn.add(new RakuSystemProperties.Schedule(NotificationCleanupJob.TYPE, cleanup));
        return new JobScheduler(jobs, worker, properties, builtIn, clock);
    }

    // ---------- 权限 ----------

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
