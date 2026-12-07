package com.sorark.sample.config;

import com.sorark.raku.ai.AiPermissions;
import com.sorark.raku.system.permission.SystemPermissions;
import com.sorark.raku.system.role.Role;
import com.sorark.raku.system.role.RoleRepository;
import com.sorark.raku.system.user.PasswordPolicy;
import com.sorark.raku.system.user.SysUser;
import com.sorark.raku.system.user.SysUserRepository;
import com.sorark.raku.system.user.UserStatus;
import com.sorark.sample.SamplePermissions;
import com.sorark.sample.customer.Customer;
import com.sorark.sample.customer.CustomerContact;
import com.sorark.sample.customer.CustomerLevel;
import com.sorark.sample.customer.CustomerRepository;
import com.sorark.sample.customer.CustomerStatus;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Currency;
import java.util.List;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * 空库时写入演示数据（与前端 MSW mock 数据一致）：角色（编辑 / 访客）、演示账号 viewer、示例用户、57 个客户。
 * 超级管理员 admin 由框架的 AdminBootstrap 创建（raku.system.bootstrap-admin-password）。
 * 生产环境设置 APP_DEMO_DATA=false 关闭。
 */
@Component
@Order(10) // 在框架的 AdminBootstrap 之后执行
@ConditionalOnBooleanProperty("app.demo-data.enabled")
public class DemoDataInitializer implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(DemoDataInitializer.class);
    private static final String[] NAMES = {"张伟", "王芳", "李娜", "刘洋", "陈静", "杨磊", "赵敏", "黄磊", "周杰", "吴琳"};
    private static final CustomerLevel[] LEVELS = CustomerLevel.values();

    private final CustomerRepository customers;
    private final SysUserRepository users;
    private final RoleRepository roles;
    private final PasswordPolicy passwordPolicy;
    private final String viewerPassword;

    /** 公网测试环境务必通过 APP_DEMO_VIEWER_PASSWORD 改掉默认密码 */
    public DemoDataInitializer(
            CustomerRepository customers,
            SysUserRepository users,
            RoleRepository roles,
            PasswordPolicy passwordPolicy,
            @Value("${app.demo-data.viewer-password}") String viewerPassword) {
        this.customers = customers;
        this.users = users;
        this.roles = roles;
        this.passwordPolicy = passwordPolicy;
        this.viewerPassword = viewerPassword;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        if (customers.count() > 0) return;

        var editor = roles.save(new Role(
                "editor",
                "编辑",
                "可维护客户，可查看用户，可使用 AI 填表",
                Set.of(
                        SamplePermissions.CUSTOMER_VIEW,
                        SamplePermissions.CUSTOMER_EDIT,
                        SystemPermissions.USER_VIEW,
                        AiPermissions.USE)));
        var viewer = roles.save(new Role("viewer", "访客", "只读", Set.of(SamplePermissions.CUSTOMER_VIEW)));
        // 承认机制的示例：信用額度変更申請的第 2 步由「承认者」承认
        var approver = roles.save(new Role(
                "approver",
                "承认者",
                "承认信用额度变更申请",
                Set.of(SamplePermissions.CUSTOMER_VIEW, SamplePermissions.CUSTOMER_APPROVE)));

        users.findByUsernameIgnoreCase("admin")
                .ifPresent(admin -> admin.update(
                        admin.getName(), "admin@example.com", null, admin.getRoleIds(), UserStatus.ACTIVE));
        users.save(user("viewer", viewerPassword, "访客", viewer));
        var base = Instant.parse("2026-01-01T00:00:00Z");
        for (int i = 0; i < 10; i++) {
            var role = i % 3 == 0 ? editor : i == 1 ? approver : viewer;
            users.save(user("user" + (i + 1), viewerPassword, NAMES[i], role)
                    .withCreatedAt(base.plus(i, ChronoUnit.DAYS)));
        }

        var list = new ArrayList<Customer>();
        for (int i = 0; i < 57; i++) {
            var customer = new Customer(
                            NAMES[i % NAMES.length] + (i + 1),
                            "customer" + (i + 1) + "@example.com",
                            LEVELS[i % LEVELS.length],
                            i % 5 == 0 ? CustomerStatus.INACTIVE : CustomerStatus.ACTIVE,
                            demoCreditLimit(i),
                            JPY)
                    .withCreatedAt(base.plus(i * 3L, ChronoUnit.DAYS));
            customer.replaceContacts(demoContacts(i));
            list.add(customer);
        }
        customers.saveAll(list);
        log.info("Demo data created: roles (editor, viewer, approver), account viewer, 10 users, 57 customers");
    }

    /** 演示数据的联系人（明细行）：每 3 个客户有 0〜2 人 */
    private static List<CustomerContact> demoContacts(int i) {
        var no = i + 1;
        return switch (i % 3) {
            case 0 ->
                List.of(
                        new CustomerContact("担当者" + no + "A", "部长", "03-1234-" + String.format("%04d", no), null),
                        new CustomerContact("担当者" + no + "B", null, null, "contact" + no + "@example.com"));
            case 1 -> List.of(new CustomerContact("担当者" + no + "A", "课长", null, null));
            default -> List.of();
        };
    }

    /** 演示数据的信用额度（日元）：每 7 个客户有 1 个未设定 */
    private static BigDecimal demoCreditLimit(int i) {
        return i % 7 == 6 ? null : BigDecimal.valueOf(1_000_000L * (i % 10 + 1));
    }

    private static final Currency JPY = Currency.getInstance("JPY");

    private SysUser user(String username, String password, String name, Role role) {
        var u = new SysUser(username, passwordPolicy.encode(password), name, UserStatus.ACTIVE);
        u.update(name, username + "@example.com", null, List.of(role.getId()), UserStatus.ACTIVE);
        return u;
    }
}
