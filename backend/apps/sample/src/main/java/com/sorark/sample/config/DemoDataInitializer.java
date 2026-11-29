package com.sorark.sample.config;

import com.sorark.sample.user.User;
import com.sorark.sample.user.UserRepository;
import com.sorark.sample.user.UserRole;
import com.sorark.sample.user.UserStatus;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * 空库时写入演示账号和示例用户（与前端 MSW mock 数据一致）。
 * 生产环境设置 APP_DEMO_DATA=false 关闭。
 */
@Component
@ConditionalOnBooleanProperty("app.demo-data.enabled")
public class DemoDataInitializer implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(DemoDataInitializer.class);
    private static final String[] NAMES = {"张伟", "王芳", "李娜", "刘洋", "陈静", "杨磊", "赵敏", "黄磊", "周杰", "吴琳"};
    private static final UserRole[] ROLES = UserRole.values();

    private final UserRepository users;
    private final PasswordEncoder passwordEncoder;
    private final String adminPassword;
    private final String viewerPassword;

    /** 公网测试环境务必通过 APP_DEMO_ADMIN_PASSWORD / APP_DEMO_VIEWER_PASSWORD 改掉默认密码 */
    public DemoDataInitializer(
            UserRepository users,
            PasswordEncoder passwordEncoder,
            @Value("${app.demo-data.admin-password}") String adminPassword,
            @Value("${app.demo-data.viewer-password}") String viewerPassword) {
        this.users = users;
        this.passwordEncoder = passwordEncoder;
        this.adminPassword = adminPassword;
        this.viewerPassword = viewerPassword;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        if (users.count() > 0) return;

        var list = new ArrayList<User>();
        list.add(new User("管理员", "admin@example.com", UserRole.ADMIN, UserStatus.ACTIVE)
                .withLogin("admin", passwordEncoder.encode(adminPassword)));
        list.add(new User("访客", "viewer@example.com", UserRole.VIEWER, UserStatus.ACTIVE)
                .withLogin("viewer", passwordEncoder.encode(viewerPassword)));

        var base = Instant.parse("2026-01-01T00:00:00Z");
        for (int i = 0; i < 57; i++) {
            list.add(new User(
                            NAMES[i % NAMES.length] + (i + 1),
                            "user" + (i + 1) + "@example.com",
                            ROLES[i % ROLES.length],
                            i % 5 == 0 ? UserStatus.DISABLED : UserStatus.ACTIVE)
                    .withCreatedAt(base.plus(i * 3L, ChronoUnit.DAYS)));
        }
        users.saveAll(list);
        log.info("Demo data created: accounts admin, viewer and 57 sample users");
    }
}
