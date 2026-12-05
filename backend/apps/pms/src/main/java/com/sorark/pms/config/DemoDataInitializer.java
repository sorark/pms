package com.sorark.pms.config;

import com.sorark.pms.PmsPermissions;
import com.sorark.pms.dept.Dept;
import com.sorark.pms.dept.DeptRepository;
import com.sorark.pms.employee.BankAccountDtos.BankAccountRequest;
import com.sorark.pms.employee.BankAccountType;
import com.sorark.pms.employee.Employee;
import com.sorark.pms.employee.EmployeeBankAccount;
import com.sorark.pms.employee.EmployeeBankAccountRepository;
import com.sorark.pms.employee.EmployeeDtos.EmployeeRequest;
import com.sorark.pms.employee.EmployeeRepository;
import com.sorark.pms.employee.EmployeeType;
import com.sorark.pms.employee.Gender;
import com.sorark.pms.position.Position;
import com.sorark.pms.position.PositionRepository;
import com.sorark.raku.system.permission.SystemPermissions;
import com.sorark.raku.system.role.Role;
import com.sorark.raku.system.role.RoleRepository;
import com.sorark.raku.system.user.PasswordPolicy;
import com.sorark.raku.system.user.SysUser;
import com.sorark.raku.system.user.SysUserRepository;
import com.sorark.raku.system.user.UserStatus;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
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
 * 空库时写入开发用的演示数据（与前端 MSW mock 数据一致）：部署、役職、社員、角色（manager / viewer）与演示账号。
 * 超级管理员 admin 由框架的 AdminBootstrap 创建。生产环境 APP_DEMO_DATA=false。
 */
@Component
@Order(10) // 在框架的 AdminBootstrap 之后执行
@ConditionalOnBooleanProperty("app.demo-data.enabled")
public class DemoDataInitializer implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(DemoDataInitializer.class);

    /** 社員コード、種別、氏名、カナ、ローマ字、性別、部署コード、役職コード、入社日、退職日、所属会社、最寄駅 */
    private record Demo(
            String code,
            EmployeeType type,
            String name,
            String kana,
            String romaji,
            Gender gender,
            String dept,
            String position,
            String hireDate,
            String retireDate,
            String company,
            String station) {}

    private static final List<Demo> EMPLOYEES = List.of(
            new Demo(
                    "E0001",
                    EmployeeType.REGULAR,
                    "山田 太郎",
                    "ヤマダ タロウ",
                    "Taro Yamada",
                    Gender.MALE,
                    "DEV",
                    "P10",
                    "2010-04-01",
                    null,
                    null,
                    "渋谷"),
            new Demo(
                    "E0002",
                    EmployeeType.REGULAR,
                    "佐藤 花子",
                    "サトウ ハナコ",
                    "Hanako Sato",
                    Gender.FEMALE,
                    "ADM",
                    "P10",
                    "2012-04-01",
                    null,
                    null,
                    "新宿"),
            new Demo(
                    "E0003",
                    EmployeeType.REGULAR,
                    "鈴木 一郎",
                    "スズキ イチロウ",
                    "Ichiro Suzuki",
                    Gender.MALE,
                    "DEV1",
                    "P20",
                    "2015-04-01",
                    null,
                    null,
                    "品川"),
            new Demo(
                    "E0004",
                    EmployeeType.REGULAR,
                    "高橋 美咲",
                    "タカハシ ミサキ",
                    "Misaki Takahashi",
                    Gender.FEMALE,
                    "DEV2",
                    "P20",
                    "2016-04-01",
                    null,
                    null,
                    "池袋"),
            new Demo(
                    "E0005",
                    EmployeeType.REGULAR,
                    "田中 健太",
                    "タナカ ケンタ",
                    "Kenta Tanaka",
                    Gender.MALE,
                    "DEV1",
                    "P30",
                    "2018-04-01",
                    null,
                    null,
                    "目黒"),
            new Demo(
                    "E0006",
                    EmployeeType.REGULAR,
                    "伊藤 さくら",
                    "イトウ サクラ",
                    "Sakura Ito",
                    Gender.FEMALE,
                    "SALES",
                    "P20",
                    "2017-10-01",
                    null,
                    null,
                    "恵比寿"),
            new Demo(
                    "E0007",
                    EmployeeType.REGULAR,
                    "渡辺 翔",
                    "ワタナベ ショウ",
                    "Sho Watanabe",
                    Gender.MALE,
                    "DEV2",
                    "P40",
                    "2021-04-01",
                    null,
                    null,
                    "中野"),
            new Demo(
                    "E0008",
                    EmployeeType.REGULAR,
                    "中村 愛",
                    "ナカムラ アイ",
                    "Ai Nakamura",
                    Gender.FEMALE,
                    "DEV1",
                    "P40",
                    "2022-04-01",
                    null,
                    null,
                    "大崎"),
            new Demo(
                    "E0009",
                    EmployeeType.CONTRACT,
                    "小林 大輔",
                    "コバヤシ ダイスケ",
                    "Daisuke Kobayashi",
                    Gender.MALE,
                    "DEV2",
                    "P40",
                    "2023-07-01",
                    null,
                    null,
                    "五反田"),
            new Demo(
                    "E0010",
                    EmployeeType.CONTRACT,
                    "加藤 由美",
                    "カトウ ユミ",
                    "Yumi Kato",
                    Gender.FEMALE,
                    "ADM",
                    "P40",
                    "2024-01-15",
                    null,
                    null,
                    "大井町"),
            new Demo(
                    "E0011",
                    EmployeeType.REGULAR,
                    "木村 優子",
                    "キムラ ユウコ",
                    "Yuko Kimura",
                    Gender.FEMALE,
                    "SALES",
                    "P40",
                    "2019-04-01",
                    "2025-03-31",
                    null,
                    "田町"),
            new Demo(
                    "F0001",
                    EmployeeType.FREELANCE,
                    "吉田 拓也",
                    "ヨシダ タクヤ",
                    "Takuya Yoshida",
                    Gender.MALE,
                    "DEV1",
                    null,
                    "2024-04-01",
                    null,
                    null,
                    "武蔵小杉"),
            new Demo(
                    "B0001",
                    EmployeeType.PARTNER,
                    "山本 直樹",
                    "ヤマモト ナオキ",
                    "Naoki Yamamoto",
                    Gender.MALE,
                    "DEV1",
                    null,
                    "2025-01-06",
                    null,
                    "株式会社テックパートナーズ",
                    "川崎"),
            new Demo(
                    "B0002",
                    EmployeeType.PARTNER,
                    "松本 恵",
                    "マツモト メグミ",
                    "Megumi Matsumoto",
                    Gender.FEMALE,
                    "DEV2",
                    null,
                    "2025-04-01",
                    null,
                    "株式会社テックパートナーズ",
                    "横浜"),
            new Demo(
                    "B0003",
                    EmployeeType.PARTNER,
                    "井上 亮",
                    "イノウエ リョウ",
                    "Ryo Inoue",
                    Gender.MALE,
                    "DEV2",
                    null,
                    "2025-10-01",
                    null,
                    "有限会社システムワークス",
                    "大宮"),
            new Demo(
                    "B0004",
                    EmployeeType.PARTNER,
                    "林 正人",
                    "ハヤシ マサト",
                    "Masato Hayashi",
                    Gender.MALE,
                    "DEV1",
                    null,
                    "2024-01-09",
                    "2025-06-30",
                    "有限会社システムワークス",
                    "千葉"));

    private final DeptRepository depts;
    private final PositionRepository positions;
    private final EmployeeRepository employees;
    private final EmployeeBankAccountRepository bankAccounts;
    private final SysUserRepository users;
    private final RoleRepository roles;
    private final PasswordPolicy passwordPolicy;
    private final String viewerPassword;

    public DemoDataInitializer(
            DeptRepository depts,
            PositionRepository positions,
            EmployeeRepository employees,
            EmployeeBankAccountRepository bankAccounts,
            SysUserRepository users,
            RoleRepository roles,
            PasswordPolicy passwordPolicy,
            @Value("${app.demo-data.viewer-password}") String viewerPassword) {
        this.depts = depts;
        this.positions = positions;
        this.employees = employees;
        this.bankAccounts = bankAccounts;
        this.users = users;
        this.roles = roles;
        this.passwordPolicy = passwordPolicy;
        this.viewerPassword = viewerPassword;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        if (depts.count() > 0) return;

        var dept = new HashMap<String, UUID>();
        var hq = save(dept, null, "HQ", "本社", 0);
        save(dept, hq, "ADM", "管理部", 1);
        save(dept, hq, "SALES", "営業部", 2);
        var dev = save(dept, hq, "DEV", "開発本部", 3);
        save(dept, dev, "DEV1", "開発第一部", 1);
        save(dept, dev, "DEV2", "開発第二部", 2);

        var position = new HashMap<String, UUID>();
        for (var p : List.of(
                new String[] {"P10", "部長", "10"},
                new String[] {"P20", "課長", "20"},
                new String[] {"P30", "主任", "30"},
                new String[] {"P40", "一般", "40"})) {
            position.put(
                    p[0],
                    positions
                            .save(new Position(p[0], p[1], Integer.parseInt(p[2])))
                            .getId());
        }

        var manager = roles.save(new Role(
                "manager",
                "人事担当",
                "社員・部署・役職を管理できる",
                Set.of(
                        PmsPermissions.EMPLOYEE_VIEW,
                        PmsPermissions.EMPLOYEE_EDIT,
                        PmsPermissions.EMPLOYEE_BANK,
                        PmsPermissions.DEPT_EDIT,
                        PmsPermissions.POSITION_EDIT,
                        SystemPermissions.USER_VIEW)));
        var viewer = roles.save(new Role("viewer", "閲覧者", "社員を閲覧のみ", Set.of(PmsPermissions.EMPLOYEE_VIEW)));
        var accounts = Map.of(
                "E0002", user("hr", "佐藤 花子", manager),
                "E0005", user("viewer", "田中 健太", viewer));

        for (int i = 0; i < EMPLOYEES.size(); i++) {
            var d = EMPLOYEES.get(i);
            var account = accounts.get(d.code());
            var internal = d.company() == null;
            var email = internal ? d.romaji().toLowerCase(Locale.ROOT).replace(' ', '.') + "@example.com" : null;
            var saved = employees.save(new Employee(new EmployeeRequest(
                    d.code(),
                    d.type(),
                    d.name(),
                    d.kana(),
                    d.romaji(),
                    d.gender(),
                    d.type() == EmployeeType.REGULAR ? LocalDate.of(1980 + i * 2 % 20, i % 12 + 1, i + 1) : null,
                    dept.get(d.dept()),
                    d.position() == null ? null : position.get(d.position()),
                    d.company(),
                    LocalDate.parse(d.hireDate()),
                    d.retireDate() == null ? null : LocalDate.parse(d.retireDate()),
                    email,
                    "090-0000-%04d".formatted(i + 1),
                    internal ? "105-0011" : null,
                    internal ? "東京都港区芝公園4-2-8" : null,
                    d.station(),
                    account == null ? null : account.getId(),
                    null,
                    null,
                    null)));
            if (i < 6) bankAccounts.save(new EmployeeBankAccount(saved.getId(), demoBankAccount(i, d.kana())));
        }
        log.info("Demo data created: 6 departments, 4 positions, {} employees, accounts hr / viewer", EMPLOYEES.size());
    }

    /** 演示用の振込口座（先頭の 6 人） */
    private static BankAccountRequest demoBankAccount(int i, String kana) {
        var banks = List.of(
                new String[] {"0001", "みずほ銀行", "001", "東京営業部"},
                new String[] {"0005", "三菱ＵＦＪ銀行", "135", "渋谷支店"},
                new String[] {"0009", "三井住友銀行", "220", "新宿支店"},
                new String[] {"9900", "ゆうちょ銀行", "018", "〇一八店"});
        var b = banks.get(i % banks.size());
        return new BankAccountRequest(
                        b[0], b[1], b[2], b[3], BankAccountType.ORDINARY, "%07d".formatted(1234560 + i), kana, null)
                .normalized();
    }

    private UUID save(Map<String, UUID> ids, UUID parentId, String code, String name, int sort) {
        var id = depts.save(new Dept(parentId, code, name, sort)).getId();
        ids.put(code, id);
        return id;
    }

    private SysUser user(String username, String name, Role role) {
        var u = new SysUser(username, passwordPolicy.encode(viewerPassword), name, UserStatus.ACTIVE);
        u.update(name, username + "@example.com", null, List.of(role.getId()), UserStatus.ACTIVE);
        return users.save(u);
    }
}
