package com.sorark.pms.config;

import com.sorark.pms.PmsPermissions;
import com.sorark.pms.bill.SupplierBillDtos.SupplierBillGenerateRequest;
import com.sorark.pms.bill.SupplierBillDtos.SupplierBillLineRequest;
import com.sorark.pms.bill.SupplierBillDtos.SupplierBillRequest;
import com.sorark.pms.bill.SupplierBillService;
import com.sorark.pms.bill.TaxRounding;
import com.sorark.pms.calendar.CalendarService;
import com.sorark.pms.company.CompanyDtos.CompanyBankAccountDto;
import com.sorark.pms.company.CompanyDtos.CompanyRequest;
import com.sorark.pms.company.CompanyDtos.PayerAccountDto;
import com.sorark.pms.company.CompanyService;
import com.sorark.pms.costrate.EmployeeCostRate;
import com.sorark.pms.costrate.EmployeeCostRateRepository;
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
import com.sorark.pms.expense.ExpenseCategory;
import com.sorark.pms.expense.ExpenseDtos.ExpenseLineRequest;
import com.sorark.pms.expense.ExpenseDtos.ExpenseRequest;
import com.sorark.pms.expense.ExpenseDtos.TravelExpenseRequest;
import com.sorark.pms.expense.ExpenseDtos.TravelLineRequest;
import com.sorark.pms.expense.ExpenseService;
import com.sorark.pms.expense.TransportMode;
import com.sorark.pms.expense.TravelLineType;
import com.sorark.pms.expense.TravelRuleDtos.TravelRuleRequest;
import com.sorark.pms.expense.TravelRuleService;
import com.sorark.pms.invoice.InvoiceDtos.GenerateRequest;
import com.sorark.pms.invoice.InvoiceDtos.InvoiceLineRequest;
import com.sorark.pms.invoice.InvoiceDtos.InvoiceRequest;
import com.sorark.pms.invoice.InvoiceDtos.InvoiceResponse;
import com.sorark.pms.invoice.InvoiceService;
import com.sorark.pms.leave.LeaveService;
import com.sorark.pms.order.ContractType;
import com.sorark.pms.order.OrderDtos.OrderLineRequest;
import com.sorark.pms.order.OrderDtos.OrderRequest;
import com.sorark.pms.order.OrderDtos.OrderResponse;
import com.sorark.pms.order.OrderService;
import com.sorark.pms.order.OrderStatus;
import com.sorark.pms.order.OrderUnit;
import com.sorark.pms.order.Settlement;
import com.sorark.pms.partner.PartnerBankAccount;
import com.sorark.pms.partner.PartnerBankAccountRepository;
import com.sorark.pms.partner.PartnerContact;
import com.sorark.pms.partner.PartnerContactRepository;
import com.sorark.pms.partner.PartnerDtos.ContactRequest;
import com.sorark.pms.partner.PartnerDtos.PartnerRequest;
import com.sorark.pms.partner.PartnerService;
import com.sorark.pms.partner.PartnerStatus;
import com.sorark.pms.partner.TransferFeeBearer;
import com.sorark.pms.payable.SupplierPaymentDtos.SupplierPaymentBatchRequest;
import com.sorark.pms.payable.SupplierPaymentService;
import com.sorark.pms.payment.PaymentDtos.AllocationRequest;
import com.sorark.pms.payment.PaymentDtos.PaymentRequest;
import com.sorark.pms.payment.PaymentMethod;
import com.sorark.pms.payment.PaymentService;
import com.sorark.pms.payroll.PayrollDtos;
import com.sorark.pms.payroll.PayrollRateService;
import com.sorark.pms.payroll.PayrollService;
import com.sorark.pms.payroll.WithholdingTaxTable;
import com.sorark.pms.position.Position;
import com.sorark.pms.position.PositionRepository;
import com.sorark.pms.project.ProjectBudgetService;
import com.sorark.pms.project.ProjectDtos.ProjectRequest;
import com.sorark.pms.project.ProjectService;
import com.sorark.pms.project.ProjectStatus;
import com.sorark.pms.project.ProjectType;
import com.sorark.pms.purchase.PurchaseDtos.PurchaseLineRequest;
import com.sorark.pms.purchase.PurchaseDtos.PurchaseRequest;
import com.sorark.pms.purchase.PurchaseService;
import com.sorark.pms.purchase.PurchaseStatus;
import com.sorark.pms.rolerule.RoleRule;
import com.sorark.pms.rolerule.RoleRuleRepository;
import com.sorark.pms.rolerule.RuleConditions;
import com.sorark.pms.salary.ResidentTaxService;
import com.sorark.pms.salary.SalaryDtos;
import com.sorark.pms.salary.SalaryService;
import com.sorark.pms.salary.TaxColumn;
import com.sorark.pms.worktime.WorkCategory;
import com.sorark.pms.worktime.WorkTimeDtos.WorkEntryRequest;
import com.sorark.pms.worktime.WorkTimeService;
import com.sorark.raku.ai.AiPermissions;
import com.sorark.raku.system.permission.SystemPermissions;
import com.sorark.raku.system.role.Role;
import com.sorark.raku.system.role.RoleRepository;
import com.sorark.raku.system.user.PasswordPolicy;
import com.sorark.raku.system.user.SysUser;
import com.sorark.raku.system.user.SysUserRepository;
import com.sorark.raku.system.user.UserStatus;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.EnumSet;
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
 * 空库时写入开发用的演示数据（与前端 MSW mock 数据一致）：部署、役職、社員、角色与权限规则、演示账号。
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
                    "HQ",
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
                    "HR",
                    "P50",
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
                    "SS",
                    "P40",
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
                    "SS2",
                    "P60",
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
                    "SS1",
                    "P70",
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
                    "GA",
                    "P60",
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
                    "SS2",
                    "P80",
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
                    "SS1",
                    "P80",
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
                    "AI",
                    "P80",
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
                    "FIN",
                    "P80",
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
                    "DS",
                    "P80",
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
                    "SS1",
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
                    "SS1",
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
                    "SS2",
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
                    "DS",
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
                    "SS1",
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
    private final RoleRuleRepository roleRules;
    private final PasswordPolicy passwordPolicy;
    private final PartnerService partners;
    private final PartnerBankAccountRepository partnerBankAccounts;
    private final OrderService orders;
    private final ProjectService projects;
    private final InvoiceService invoices;
    private final CompanyService company;
    private final PaymentService payments;
    private final PurchaseService purchases;
    private final PartnerContactRepository contacts;
    private final SupplierBillService bills;
    private final SupplierPaymentService supplierPayments;
    private final WorkTimeService workTimes;
    private final LeaveService leaves;
    private final CalendarService calendar;
    private final ExpenseService expenses;
    private final ProjectBudgetService budgets;
    private final EmployeeCostRateRepository costRates;
    private final SalaryService salaries;
    private final ResidentTaxService residentTaxes;
    private final PayrollRateService payrollRates;
    private final TravelRuleService travelRules;
    private final WithholdingTaxTable taxTable;
    private final PayrollService payroll;
    private final String viewerPassword;

    public DemoDataInitializer(
            DeptRepository depts,
            PositionRepository positions,
            EmployeeRepository employees,
            EmployeeBankAccountRepository bankAccounts,
            SysUserRepository users,
            RoleRepository roles,
            RoleRuleRepository roleRules,
            PasswordPolicy passwordPolicy,
            PartnerService partners,
            PartnerBankAccountRepository partnerBankAccounts,
            OrderService orders,
            ProjectService projects,
            InvoiceService invoices,
            CompanyService company,
            PaymentService payments,
            PurchaseService purchases,
            PartnerContactRepository contacts,
            SupplierBillService bills,
            SupplierPaymentService supplierPayments,
            WorkTimeService workTimes,
            LeaveService leaves,
            CalendarService calendar,
            ExpenseService expenses,
            ProjectBudgetService budgets,
            EmployeeCostRateRepository costRates,
            SalaryService salaries,
            ResidentTaxService residentTaxes,
            PayrollRateService payrollRates,
            TravelRuleService travelRules,
            WithholdingTaxTable taxTable,
            PayrollService payroll,
            @Value("${app.demo-data.viewer-password}") String viewerPassword) {
        this.depts = depts;
        this.positions = positions;
        this.employees = employees;
        this.bankAccounts = bankAccounts;
        this.users = users;
        this.roles = roles;
        this.roleRules = roleRules;
        this.passwordPolicy = passwordPolicy;
        this.partners = partners;
        this.partnerBankAccounts = partnerBankAccounts;
        this.orders = orders;
        this.projects = projects;
        this.invoices = invoices;
        this.company = company;
        this.payments = payments;
        this.purchases = purchases;
        this.contacts = contacts;
        this.bills = bills;
        this.supplierPayments = supplierPayments;
        this.workTimes = workTimes;
        this.leaves = leaves;
        this.calendar = calendar;
        this.expenses = expenses;
        this.budgets = budgets;
        this.costRates = costRates;
        this.salaries = salaries;
        this.residentTaxes = residentTaxes;
        this.payrollRates = payrollRates;
        this.travelRules = travelRules;
        this.taxTable = taxTable;
        this.payroll = payroll;
        this.viewerPassword = viewerPassword;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        if (depts.count() > 0) return;

        var dept = new HashMap<String, UUID>();
        var hq = save(dept, null, "HQ", "本社", 0);
        var adm = save(dept, hq, "ADM", "管理本部", 1);
        save(dept, adm, "FIN", "財務経理部", 1);
        save(dept, adm, "GA", "総務部", 2);
        save(dept, adm, "HR", "人事部", 3);
        var biz = save(dept, hq, "BIZ", "事業本部", 2);
        var ss = save(dept, biz, "SS", "システムソリューション事業部", 1);
        save(dept, ss, "SS1", "第一開発部", 1);
        save(dept, ss, "SS2", "第二開発部", 2);
        save(dept, biz, "DS", "デジタルサービス事業部", 2);
        save(dept, biz, "AI", "AIソリューション事業部", 3);
        save(dept, biz, "BD", "事業推進部", 9);

        // 役職：sort が小さいほど上位（権限ルールの「○○以上」に使う）
        var position = new HashMap<String, UUID>();
        for (var p : List.of(
                new String[] {"P10", "代表取締役社長", "10"},
                new String[] {"P20", "取締役", "20"},
                new String[] {"P30", "本部長", "30"},
                new String[] {"P40", "事業部長", "40"},
                new String[] {"P50", "部長", "50"},
                new String[] {"P60", "課長", "60"},
                new String[] {"P70", "主任", "70"},
                new String[] {"P80", "一般", "80"})) {
            position.put(
                    p[0],
                    positions
                            .save(new Position(p[0], p[1], Integer.parseInt(p[2])))
                            .getId());
        }

        // ロールは機能（できること）で分ける。役職名・部署名は使わない。
        // 誰に付けるかは権限ルール（部署 × 役職 × 社員種別）で決める。viewer だけ手動
        var basic = role(
                "basic",
                "基本利用",
                "取引先・プロジェクト・受注の参照、AI 助手（AI が見られる内容は各業務の権限による）",
                PmsPermissions.PARTNER_VIEW,
                PmsPermissions.PROJECT_VIEW,
                PmsPermissions.ORDER_VIEW,
                AiPermissions.USE);
        var approver = role(
                "approver",
                "申請承認",
                "作業時間・経費精算・発注の承認（一覧の参照を含む）",
                PmsPermissions.EMPLOYEE_VIEW,
                PmsPermissions.WORKTIME_VIEW,
                PmsPermissions.WORKTIME_APPROVE,
                PmsPermissions.EXPENSE_VIEW,
                PmsPermissions.EXPENSE_APPROVE,
                PmsPermissions.PURCHASE_VIEW,
                PmsPermissions.PURCHASE_APPROVE);
        var analytics = role("analytics", "経営分析", "月度粗利の参照", PmsPermissions.EMPLOYEE_VIEW, PmsPermissions.PROFIT_VIEW);
        var personnel = role(
                "personnel",
                "人事管理",
                "社員・部署・役職・年休の管理、姓名等の変更申請の承認",
                PmsPermissions.EMPLOYEE_VIEW,
                PmsPermissions.EMPLOYEE_EDIT,
                PmsPermissions.DEPT_EDIT,
                PmsPermissions.POSITION_EDIT,
                PmsPermissions.LEAVE_VIEW,
                PmsPermissions.LEAVE_EDIT,
                PmsPermissions.EMPLOYEE_COST,
                PmsPermissions.PAYROLL_VIEW,
                PmsPermissions.PAYROLL_EDIT,
                SystemPermissions.USER_VIEW);
        var billing = role(
                "billing",
                "請求・入金",
                "請求書の作成・確定申請の承認・取消、入金・消込（作業時間の参照を含む）",
                PmsPermissions.INVOICE_VIEW,
                PmsPermissions.INVOICE_EDIT,
                PmsPermissions.INVOICE_ISSUE,
                PmsPermissions.PAYMENT_EDIT,
                PmsPermissions.WORKTIME_VIEW);
        var payment = role(
                "payment",
                "支払",
                "仕入の確定・支払・全銀データ、経費精算の確認・支払",
                PmsPermissions.PURCHASE_VIEW,
                PmsPermissions.PAYABLE_VIEW,
                PmsPermissions.PAYABLE_EDIT,
                PmsPermissions.EXPENSE_VIEW,
                PmsPermissions.EXPENSE_PAY);
        var bank = role(
                "bank",
                "口座管理",
                "社員・取引先の振込口座の参照・変更、口座変更申請の承認、自社情報（振込元）",
                PmsPermissions.EMPLOYEE_VIEW,
                PmsPermissions.EMPLOYEE_BANK,
                PmsPermissions.PARTNER_BANK,
                PmsPermissions.COMPANY_EDIT);
        var systemAdmin = role(
                "system_admin",
                "システム管理",
                "ユーザー・ロール・権限ルール・操作ログ・ジョブ・申請一覧の管理",
                SystemPermissions.USER_VIEW,
                SystemPermissions.USER_EDIT,
                SystemPermissions.ROLE_VIEW,
                SystemPermissions.ROLE_EDIT,
                SystemPermissions.AUDIT_VIEW,
                SystemPermissions.JOB_VIEW,
                SystemPermissions.JOB_EDIT,
                SystemPermissions.APPROVAL_VIEW);
        var calendar = role("calendar", "会社カレンダー", "会社の休日の登録・祝日の取り込み", PmsPermissions.CALENDAR_EDIT);
        var partnerEditor =
                role("partner_editor", "取引先管理", "取引先の登録・編集", PmsPermissions.PARTNER_VIEW, PmsPermissions.PARTNER_EDIT);
        var orderEditor = role(
                "order_editor",
                "受注管理",
                "プロジェクト・受注・発注の登録・編集、請求書の作成（下書き）・確定申請、作業時間の参照・代理入力",
                PmsPermissions.PROJECT_VIEW,
                PmsPermissions.PROJECT_EDIT,
                PmsPermissions.ORDER_VIEW,
                PmsPermissions.ORDER_EDIT,
                PmsPermissions.INVOICE_VIEW,
                PmsPermissions.INVOICE_EDIT,
                PmsPermissions.PURCHASE_VIEW,
                PmsPermissions.PURCHASE_EDIT,
                PmsPermissions.WORKTIME_VIEW,
                PmsPermissions.WORKTIME_EDIT);
        var viewer = role("viewer", "社員閲覧", "社員の参照のみ（手動で付与）", PmsPermissions.EMPLOYEE_VIEW);

        // 権限ルール：全員 → 基本利用、部長以上 → 承認・経営分析、管理本部の各部 → その部の機能
        rule(null, false, null, false, EnumSet.of(EmployeeType.REGULAR, EmployeeType.CONTRACT), basic, "全正社員・契約社員");
        rule(null, false, position.get("P50"), true, null, approver, null);
        rule(null, false, position.get("P50"), true, null, analytics, null);
        rule(dept.get("HR"), true, null, false, null, personnel, null);
        rule(dept.get("FIN"), true, null, false, null, billing, null);
        rule(dept.get("FIN"), true, null, false, null, payment, null);
        rule(dept.get("FIN"), true, null, false, null, bank, null);
        rule(dept.get("FIN"), true, null, false, null, analytics, null);
        rule(dept.get("GA"), true, null, false, null, systemAdmin, null);
        rule(dept.get("GA"), true, null, false, null, calendar, null);
        // 取引先：事業推進部・総務部・財務経理部と事業部長以上は登録・編集
        for (var code : List.of("BD", "GA", "FIN")) rule(dept.get(code), true, null, false, null, partnerEditor, null);
        rule(null, false, position.get("P40"), true, null, partnerEditor, null);
        // 受注：事業本部の課長以上と事業推進部は登録・編集
        rule(dept.get("BIZ"), true, position.get("P60"), true, null, orderEditor, null);
        rule(dept.get("BD"), true, null, false, null, orderEditor, null);

        var accounts = Map.of(
                "E0002", user("hr", "佐藤 花子", List.of()),
                "E0005", user("viewer", "田中 健太", List.of(viewer.getId())),
                "E0003", user("bucho", "鈴木 一郎", List.of()),
                "E0006", user("sysops", "伊藤 さくら", List.of()),
                "E0008", user("member", "中村 愛", List.of()),
                "E0010", user("keiri", "加藤 由美", List.of()),
                // BP も自分の作業時間を入力する（ロールなし：マイページと作業時間だけ）
                "B0001", user("bp", "山本 直樹", List.of()));

        // 自社の社員 → 取引先（自社担当は社員）→ BP・個人事業主（所属会社は取引先）の順に作る
        var employeeIds = new HashMap<String, UUID>();
        for (int i = 0; i < EMPLOYEES.size(); i++)
            if (EMPLOYEES.get(i).company() == null)
                employeeIds.put(EMPLOYEES.get(i).code(), demoEmployee(i, accounts, dept, position, null));
        var partnerIds = demoPartners(employeeIds);
        for (int i = 0; i < EMPLOYEES.size(); i++) {
            var company = EMPLOYEES.get(i).company();
            if (company != null)
                employeeIds.put(
                        EMPLOYEES.get(i).code(), demoEmployee(i, accounts, dept, position, partnerIds.get(company)));
        }
        demoCompany();
        var firstOrder = demoOrders(partnerIds, employeeIds, dept);
        demoInvoices(firstOrder);
        // 年休の自動付与（入社日から）。作業表の年休は付与から差し引く
        leaves.grantAll();
        demoWorkTime(employeeIds, accounts.get("E0003").getId());
        demoExpenses(employeeIds, accounts.get("E0003").getId(), firstOrder);
        demoCostRates(employeeIds);
        demoSalaries(employeeIds);
        demoPayroll();
        log.info(
                "Demo data created: {} departments, 8 positions, {} employees, role rules, accounts hr / viewer / bucho / sysops / member / keiri / bp",
                dept.size(),
                EMPLOYEES.size());
    }

    /**
     * 演示用の作業時間（2026-11）：田中（E0005、SE）は平日（祝日を除く）9:00〜18:00 を入力して承認済み（20 日は年休、
     * 27 日は午前半休で 13:00〜18:00、10 日は 20:00 まで残業）、山本（B0001、BP）は前半だけ入力した未提出。
     * 受注明細は「基幹システム保守・開発支援」
     */
    private void demoWorkTime(Map<String, UUID> employeeIds, UUID approverId) {
        var month = YearMonth.of(2026, 11);
        for (var code : List.of("E0005", "B0001")) {
            var employeeId = employeeIds.get(code);
            var line = workTimes.assignments(employeeId, month).getFirst().orderLineId();
            var entries = new ArrayList<WorkEntryRequest>();
            var holidays = calendar.holidays(month.atDay(1), month.atEndOfMonth());
            for (var d = month.atDay(1); !d.isAfter(month.atEndOfMonth()); d = d.plusDays(1)) {
                if (CalendarService.isWeekend(d) || holidays.containsKey(d)) continue;
                if (code.equals("B0001") && d.getDayOfMonth() > 15) break;
                var tanaka = code.equals("E0005");
                if (tanaka && d.getDayOfMonth() == 20) {
                    entries.add(
                            new WorkEntryRequest(d, WorkCategory.PAID_LEAVE, null, null, null, null, null, "私用", null));
                    continue;
                }
                var half = tanaka && d.getDayOfMonth() == 27;
                if (half)
                    entries.add(new WorkEntryRequest(
                            d, WorkCategory.HALF_PAID_LEAVE, null, null, null, null, null, null, null));
                entries.add(new WorkEntryRequest(
                        d,
                        WorkCategory.ORDER,
                        line,
                        null,
                        LocalTime.of(half ? 13 : 9, 0),
                        LocalTime.of(tanaka && d.getDayOfMonth() == 10 ? 20 : 18, 0),
                        half ? 0 : 60,
                        d.getDayOfMonth() == 2 ? "定例会議" : tanaka && d.getDayOfMonth() == 10 ? "リリース対応" : null,
                        null));
            }
            workTimes.saveDirectly(employeeId, month, entries);
        }
        workTimes.approveDirectly(employeeIds.get("E0005"), month, approverId);
    }

    /**
     * 演示用の旅費規程と経費精算：旅費規程（2026 年 1 月から、日当 日帰り 1,000 / 宿泊 2,000、宿泊費の上限 10,000）。
     * 田中（E0005）の 11 月の旅費交通費（客先訪問、受注「基幹システム保守・開発支援」に関連付けて月度粗利の原価に入る）は
     * 経理確認済み（支払待ち）、佐藤（E0002）の 12 月の旅費交通費（大阪出張、宿泊費は上限超え）は承認済みで経理の確認待ち、
     * 中村（E0008）の書籍購入の経費精算は未申請（下書き）
     */
    private void demoExpenses(Map<String, UUID> employeeIds, UUID approverId, UUID orderId) {
        travelRules.create(new TravelRuleRequest(
                null, "2026-01", new BigDecimal("1000"), new BigDecimal("2000"), new BigDecimal("10000"), "演示用の旅費規程"));
        var visits = expenses.createTravelDirectly(
                employeeIds.get("E0005"),
                travelRequest(
                        "2026-11",
                        transportLine(
                                LocalDate.of(2026, 11, 5),
                                TransportMode.TRAIN,
                                "新宿",
                                "横浜",
                                "550",
                                "客先訪問（定例会）",
                                orderId),
                        transportLine(
                                LocalDate.of(2026, 11, 18),
                                TransportMode.TRAIN,
                                "新宿",
                                "品川",
                                "210",
                                "客先訪問（リリース打合せ）",
                                orderId)));
        expenses.approveDirectly(visits, approverId, true);
        var trip = expenses.createTravelDirectly(
                employeeIds.get("E0002"),
                travelRequest(
                        "2026-12",
                        transportLine(
                                LocalDate.of(2026, 12, 3),
                                TransportMode.SHINKANSEN,
                                "東京",
                                "新大阪",
                                "14720",
                                "大阪出張（採用説明会）",
                                null),
                        new TravelLineRequest(
                                LocalDate.of(2026, 12, 3),
                                TravelLineType.LODGING,
                                null,
                                null,
                                null,
                                null,
                                new BigDecimal("12800"),
                                "ホテル大阪ベイ 1 泊",
                                "説明会会場近くのホテルが満室のため",
                                null,
                                null),
                        new TravelLineRequest(
                                LocalDate.of(2026, 12, 3),
                                TravelLineType.PER_DIEM_STAY,
                                null,
                                null,
                                null,
                                null,
                                null,
                                "大阪出張（採用説明会）",
                                null,
                                null,
                                null),
                        new TravelLineRequest(
                                LocalDate.of(2026, 12, 4),
                                TravelLineType.PER_DIEM_DAY,
                                null,
                                null,
                                null,
                                null,
                                null,
                                "大阪出張（採用説明会）",
                                null,
                                null,
                                null)));
        expenses.approveDirectly(trip, approverId, false);
        expenses.createDirectly(
                employeeIds.get("E0008"),
                expenseRequest(
                        "技術書の購入",
                        new ExpenseLineRequest(
                                LocalDate.of(2026, 12, 8),
                                ExpenseCategory.BOOKS,
                                "『実践 Spring Boot』",
                                "書店",
                                new BigDecimal("3960"),
                                null,
                                null,
                                null)));
    }

    private static TravelExpenseRequest travelRequest(String month, TravelLineRequest... lines) {
        return new TravelExpenseRequest(null, month, null, List.of(lines), List.of());
    }

    /** 交通費の明細（往復、fare は片道運賃） */
    private static TravelLineRequest transportLine(
            LocalDate date, TransportMode mode, String from, String to, String fare, String purpose, UUID orderId) {
        return new TravelLineRequest(
                date,
                TravelLineType.TRANSPORT,
                mode,
                from,
                to,
                true,
                new BigDecimal(fare),
                purpose,
                null,
                orderId,
                null);
    }

    private static ExpenseRequest expenseRequest(String title, ExpenseLineRequest... lines) {
        return new ExpenseRequest(null, title, null, null, List.of(lines), List.of());
    }

    /** 演示用の社員（EMPLOYEES の i 番目）。partnerId は BP・個人事業主の所属会社 */
    private UUID demoEmployee(
            int i, Map<String, SysUser> accounts, Map<String, UUID> dept, Map<String, UUID> position, UUID partnerId) {
        var d = EMPLOYEES.get(i);
        var account = accounts.get(d.code());
        var internal = partnerId == null;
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
                partnerId,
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
        return saved.getId();
    }

    /** 演示用の取引先（架空の会社。コードは T001 から採番）。BP の所属会社も含み、名称 → ID を返す */
    private Map<String, UUID> demoPartners(Map<String, UUID> employeeIds) {
        var sakura = partners.create(new PartnerRequest(
                "株式会社さくらシステムズ",
                "サクラシステムズ",
                "さくらシステムズ",
                "Sakura Systems Co., Ltd.",
                "Sakura Systems",
                true,
                false,
                "代表取締役 桜井 誠",
                "4010001234567",
                "T4010001234567",
                "100-0005",
                "東京都千代田区丸の内1-1-1",
                "03-1234-5678",
                "03-1234-5679",
                "https://sakura-systems.example.com",
                31,
                1,
                31,
                null,
                employeeIds.get("E0003"),
                PartnerStatus.ACTIVE,
                "基幹システム保守の継続案件あり",
                null));
        partners.createContact(
                sakura.id(),
                new ContactRequest(
                        "桜井 一郎",
                        "サクライ イチロウ",
                        "情報システム部",
                        "部長",
                        "ichiro.sakurai@sakura-systems.example.com",
                        "03-1234-5600",
                        "090-1111-2222",
                        true,
                        null,
                        null));
        partners.createContact(
                sakura.id(),
                new ContactRequest(
                        "森 由紀",
                        "モリ ユキ",
                        "情報システム部",
                        "主任",
                        "yuki.mori@sakura-systems.example.com",
                        "03-1234-5601",
                        null,
                        false,
                        null,
                        null));
        var tech = partners.create(new PartnerRequest(
                "株式会社テックパートナーズ",
                "テックパートナーズ",
                "テックパートナーズ",
                "Tech Partners Inc.",
                "Tech Partners",
                false,
                true,
                "代表取締役 竹内 修",
                "8010401098765",
                "T8010401098765",
                "220-0012",
                "神奈川県横浜市西区みなとみらい2-2-1",
                "045-123-4567",
                null,
                "https://techpartners.example.com",
                31,
                1,
                31,
                null,
                employeeIds.get("E0004"),
                PartnerStatus.ACTIVE,
                "BP（山本さん、松本さん）の所属会社",
                null));
        partners.createContact(
                tech.id(),
                new ContactRequest(
                        "竹内 美穂",
                        "タケウチ ミホ",
                        "営業部",
                        null,
                        "miho.takeuchi@techpartners.example.com",
                        "045-123-4500",
                        null,
                        true,
                        null,
                        null));
        partnerBankAccounts.save(new PartnerBankAccount(
                tech.id(),
                new BankAccountRequest(
                                "0005",
                                "三菱ＵＦＪ銀行",
                                "135",
                                "渋谷",
                                BankAccountType.CHECKING,
                                "7654321",
                                "カ）テツクパートナーズ",
                                null)
                        .normalized()));
        var toto = partners.create(new PartnerRequest(
                "東都物産株式会社",
                "トウトブッサン",
                "東都物産",
                "Toto Bussan Corporation",
                null,
                true,
                true,
                "代表取締役社長 東 健司",
                "1011101055501",
                "T1011101055501",
                "103-0027",
                "東京都中央区日本橋2-3-4",
                "03-9876-5432",
                "03-9876-5433",
                null,
                20,
                1,
                10,
                null,
                employeeIds.get("E0003"),
                PartnerStatus.ACTIVE,
                null,
                null));
        var mirai = partners.create(new PartnerRequest(
                "株式会社みらいデータ",
                "ミライデータ",
                null,
                null,
                null,
                true,
                false,
                null,
                "2020001077777",
                null,
                null,
                "大阪府大阪市北区梅田3-1-1",
                "06-1111-2222",
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                PartnerStatus.STOPPED,
                "2024 年度で取引終了",
                null));
        var works = partners.create(new PartnerRequest(
                "有限会社システムワークス",
                "システムワークス",
                "システムワークス",
                null,
                null,
                false,
                true,
                "代表取締役 西村 透",
                null,
                null,
                "330-0854",
                "埼玉県さいたま市大宮区桜木町1-7-5",
                "048-111-2222",
                null,
                null,
                31,
                2,
                10,
                TransferFeeBearer.THEIRS,
                employeeIds.get("E0004"),
                PartnerStatus.ACTIVE,
                "BP（井上さん）の所属会社",
                null));
        return Map.of(
                sakura.name(), sakura.id(),
                toto.name(), toto.id(),
                mirai.name(), mirai.id(),
                tech.name(), tech.id(),
                works.name(), works.id());
    }

    /**
     * 演示用の原価単価：正社員・契約社員に 2026-04 から役職に応じた時間単価、田中（E0005）は 2026-10 から昇給。
     * BP・個人事業主は発注で原価を計上するので登録しない
     */
    private void demoCostRates(Map<String, UUID> employeeIds) {
        var april = LocalDate.of(2026, 4, 1);
        var yen = java.util.Currency.getInstance("JPY");
        for (var d : EMPLOYEES) {
            if (!d.type().employed()) continue;
            var rate = switch (d.code()) {
                case "E0001", "E0002" -> 6000;
                case "E0003", "E0004", "E0011" -> 5000;
                default -> 3500;
            };
            costRates.save(new EmployeeCostRate(
                    employeeIds.get(d.code()), april, java.math.BigDecimal.valueOf(rate), yen, null));
        }
        costRates.save(new EmployeeCostRate(
                employeeIds.get("E0005"), LocalDate.of(2026, 10, 1), java.math.BigDecimal.valueOf(3800), yen, "昇給"));
    }

    /**
     * 演示用の給与マスタ（2026-04 から）と住民税（2026 年度）。幹部は役職手当、一般社員は固定残業（月 200 時間まで）。
     * E0005 は 2026-10 に昇給
     */
    private void demoSalaries(Map<String, UUID> employeeIds) {
        for (var d : EMPLOYEES) {
            if (!d.type().employed()) continue;
            var id = employeeIds.get(d.code());
            var allowances = new java.util.ArrayList<SalaryDtos.AllowanceItem>();
            long base;
            long standard;
            Long fixed = null;
            long residentTax;
            switch (d.code()) {
                case "E0001", "E0002" -> {
                    base = 600_000;
                    standard = 650_000;
                    residentTax = 40_000;
                    allowances.add(allowance("役職手当", 50_000, true, true));
                }
                case "E0003", "E0004", "E0011" -> {
                    base = 450_000;
                    standard = 500_000;
                    residentTax = 25_000;
                    allowances.add(allowance("役職手当", 30_000, true, true));
                }
                default -> {
                    base = 280_000;
                    standard = 340_000;
                    residentTax = 12_000;
                    fixed = 40_000L;
                }
            }
            allowances.add(allowance("通勤手当", 15_000, false, false));
            salaries.create(id, salary("2026-04", base, allowances, fixed, standard, "E0001".equals(d.code()) ? 2 : 0));
            residentTaxes.create(
                    id,
                    new SalaryDtos.ResidentTaxRequest(
                            2026,
                            java.math.BigDecimal.valueOf(residentTax + 800),
                            java.math.BigDecimal.valueOf(residentTax),
                            null,
                            null,
                            null));
        }
        salaries.create(
                employeeIds.get("E0005"),
                salary("2026-10", 300_000, List.of(allowance("通勤手当", 15_000, false, false)), 40_000L, 360_000, 0));
    }

    /**
     * 演示用の給与計算：料率（2026-04 から、演示値）・源泉徴収税額表（概算、2026・2027 年）と 2026-11 の給与計算（下書き）
     */
    private void demoPayroll() {
        payrollRates.create(new PayrollDtos.PayrollRateRequest(
                "2026-04",
                new java.math.BigDecimal("9.85"),
                new java.math.BigDecimal("1.59"),
                new java.math.BigDecimal("18.3"),
                new java.math.BigDecimal("0.23"),
                new java.math.BigDecimal("0.55"),
                java.math.BigDecimal.valueOf(160),
                new java.math.BigDecimal("1.25"),
                new java.math.BigDecimal("1.35"),
                "演示値：協会けんぽ・厚生労働省の公表値で更新してください",
                null));
        for (var year : List.of(2026, 2027)) taxTable.replace(year, DemoTaxTable.rows(), DemoTaxTable.NOTE, null);
        payroll.create(new PayrollDtos.PayrollRunCreateRequest("2026-11", null, null));
    }

    private static SalaryDtos.AllowanceItem allowance(String name, long amount, boolean taxable, boolean base) {
        return new SalaryDtos.AllowanceItem(name, java.math.BigDecimal.valueOf(amount), taxable, base);
    }

    private static SalaryDtos.SalaryRequest salary(
            String month,
            long base,
            List<SalaryDtos.AllowanceItem> allowances,
            Long fixedOvertimePay,
            long standard,
            int dependents) {
        return new SalaryDtos.SalaryRequest(
                month,
                java.math.BigDecimal.valueOf(base),
                null,
                allowances,
                fixedOvertimePay == null ? null : java.math.BigDecimal.valueOf(200),
                fixedOvertimePay == null ? null : java.math.BigDecimal.valueOf(fixedOvertimePay),
                true,
                java.math.BigDecimal.valueOf(standard),
                java.math.BigDecimal.valueOf(standard),
                true,
                TaxColumn.KO,
                dependents,
                null,
                null);
    }

    /** 演示用の受注：契約形態・状態・精算条件の各パターン（番号は登録順に J{年}-0001〜） */
    private UUID demoOrders(Map<String, UUID> partnerIds, Map<String, UUID> employeeIds, Map<String, UUID> dept) {
        var sakura = partnerIds.get("株式会社さくらシステムズ");
        var toto = partnerIds.get("東都物産株式会社");
        var mirai = partnerIds.get("株式会社みらいデータ");
        // プロジェクト：受注は必ずいずれかのプロジェクトに属する（SES の契約更新・保守など同じ案件の受注をまとめる）
        var sakuraCore = project(
                "さくらシステムズ 基幹システム",
                ProjectType.SES,
                ProjectStatus.ACTIVE,
                sakura,
                dept.get("SS1"),
                employeeIds.get("E0003"),
                "2026-04-01",
                null,
                "開発支援（準委任）と年間保守");
        // 予算（プロジェクト全体）：売上 2,400 万・原価 1,600 万・工数 3,200 時間
        budgets.update(
                sakuraCore,
                new ProjectBudgetService.ProjectBudgetRequest(
                        java.math.BigDecimal.valueOf(24_000_000),
                        java.math.BigDecimal.valueOf(16_000_000),
                        java.math.BigDecimal.valueOf(3200),
                        null,
                        0L));
        var totoLogistics = project(
                "東都物産 物流システム改修",
                ProjectType.DEVELOPMENT,
                ProjectStatus.COMPLETED,
                toto,
                dept.get("SS2"),
                employeeIds.get("E0004"),
                "2025-10-01",
                "2026-03-31",
                null);
        var miraiPlatform = project(
                "みらいデータ 分析基盤構築",
                ProjectType.DEVELOPMENT,
                ProjectStatus.PROPOSAL,
                mirai,
                dept.get("DS"),
                employeeIds.get("E0011"),
                "2026-07-01",
                "2026-12-31",
                "見積提出済み");
        var miraiEntry = project(
                "みらいデータ データ入力支援",
                ProjectType.SES,
                ProjectStatus.ACTIVE,
                mirai,
                dept.get("DS"),
                employeeIds.get("E0011"),
                "2026-06-01",
                null,
                null);
        var totoAi = project(
                "東都物産 在庫需要予測 AI",
                ProjectType.DEVELOPMENT,
                ProjectStatus.LOST,
                toto,
                dept.get("AI"),
                employeeIds.get("E0009"),
                "2026-04-01",
                "2026-06-30",
                "他社に決定");
        var totoSales = project(
                "東都物産 販売管理システム",
                ProjectType.SES,
                ProjectStatus.ACTIVE,
                toto,
                dept.get("SS1"),
                employeeIds.get("E0003"),
                "2026-10-01",
                null,
                null);
        // 社内プロジェクト（受注なし）
        project(
                "社内 工数管理システム開発",
                ProjectType.INTERNAL,
                ProjectStatus.ACTIVE,
                null,
                dept.get("SS1"),
                employeeIds.get("E0003"),
                "2026-04-01",
                null,
                "本システム（PMS）の開発");
        var first = orders.create(order(
                sakuraCore,
                sakura,
                "基幹システム保守・開発支援",
                ContractType.QUASI_MANDATE,
                OrderStatus.ORDERED,
                "2026-03-10",
                "2026-04-01",
                "2027-03-31",
                dept.get("SS1"),
                employeeIds.get("E0003"),
                "SK-2026-0042",
                List.of(
                        line(
                                "SE（開発支援）",
                                employeeIds.get("E0005"),
                                OrderUnit.MONTH,
                                "800000",
                                "12",
                                range("5000", "5700")),
                        line(
                                "PG（開発支援）",
                                employeeIds.get("B0001"),
                                OrderUnit.MONTH,
                                "700000",
                                "12",
                                range("4300", "5000"))),
                "毎月末に作業報告書を提出"));
        orders.create(order(
                sakuraCore,
                sakura,
                "基幹システム保守（年間）",
                ContractType.OTHER,
                OrderStatus.ORDERED,
                "2026-03-10",
                "2026-04-01",
                "2027-03-31",
                dept.get("SS1"),
                employeeIds.get("E0003"),
                null,
                List.of(line("システム保守（月額）", null, OrderUnit.LOT, "150000", "12", null)),
                null));
        orders.create(order(
                totoLogistics,
                toto,
                "物流システム改修",
                ContractType.QUASI_MANDATE,
                OrderStatus.COMPLETED,
                "2025-09-20",
                "2025-10-01",
                "2026-03-31",
                dept.get("SS2"),
                employeeIds.get("E0004"),
                "TT-25-118",
                List.of(line("SE（改修）", employeeIds.get("E0007"), OrderUnit.MONTH, "750000", "6", null)),
                null));
        orders.create(order(
                miraiPlatform,
                mirai,
                "データ分析基盤構築",
                ContractType.CONTRACT_WORK,
                OrderStatus.PROSPECT,
                null,
                "2026-07-01",
                "2026-12-31",
                dept.get("DS"),
                employeeIds.get("E0011"),
                null,
                List.of(
                        line("要件定義", null, OrderUnit.LOT, "3000000", "1", null),
                        line("設計・開発・テスト", null, OrderUnit.LOT, "12000000", "1", null)),
                "見積提出済み（6 月中に回答予定）"));
        var dispatch = orders.create(order(
                miraiEntry,
                mirai,
                "データ入力支援（派遣）",
                ContractType.DISPATCH,
                OrderStatus.ORDERED,
                "2026-05-15",
                "2026-06-01",
                "2026-11-30",
                dept.get("DS"),
                employeeIds.get("E0011"),
                null,
                List.of(line("データ入力オペレーター", employeeIds.get("B0002"), OrderUnit.HOUR, "4500", "960", null)),
                null));
        orders.create(order(
                totoAi,
                toto,
                "在庫需要予測 AI の検証",
                ContractType.CONTRACT_WORK,
                OrderStatus.LOST,
                null,
                "2026-04-01",
                "2026-06-30",
                dept.get("AI"),
                employeeIds.get("E0009"),
                null,
                List.of(line("PoC 一式", null, OrderUnit.LOT, "2500000", "1", null)),
                "他社に決定"));
        // 中村（E0008、member）の作業時間の入力先
        orders.create(order(
                totoSales,
                toto,
                "販売管理システム追加開発",
                ContractType.QUASI_MANDATE,
                OrderStatus.ORDERED,
                "2026-09-15",
                "2026-10-01",
                "2027-03-31",
                dept.get("SS1"),
                employeeIds.get("E0003"),
                "TT-26-077",
                List.of(line(
                        "SE（追加開発）", employeeIds.get("E0008"), OrderUnit.MONTH, "720000", "6", range("4500", "5100"))),
                null));
        demoPurchases(partnerIds, employeeIds, dept, first, dispatch);
        return first.id();
    }

    /** 演示用の発注：受注の BP 要員への発注（受注明細と対応、粗利あり）と、受注と関係しない下書き */
    private void demoPurchases(
            Map<String, UUID> partnerIds,
            Map<String, UUID> employeeIds,
            Map<String, UUID> dept,
            OrderResponse first,
            OrderResponse dispatch) {
        var tech = partnerIds.get("株式会社テックパートナーズ");
        var works = partnerIds.get("有限会社システムワークス");
        var pg = createPurchase(
                tech,
                first.id(),
                "基幹システム保守・開発支援（PG 要員）",
                ContractType.QUASI_MANDATE,
                PurchaseStatus.ORDERED,
                "2026-03-20",
                "2026-04-01",
                "2027-03-31",
                dept.get("SS1"),
                employeeIds.get("E0003"),
                List.of(purchaseLine(
                        "PG（開発支援）",
                        employeeIds.get("B0001"),
                        OrderUnit.MONTH,
                        "600000",
                        "12",
                        range("3700", "4300"),
                        first.lines().get(1).id())),
                "注文請書受領済み");
        var operator = createPurchase(
                tech,
                dispatch.id(),
                "データ入力支援（オペレーター）",
                ContractType.DISPATCH,
                PurchaseStatus.ORDERED,
                "2026-05-20",
                "2026-06-01",
                "2026-11-30",
                dept.get("DS"),
                employeeIds.get("E0011"),
                List.of(purchaseLine(
                        "データ入力オペレーター",
                        employeeIds.get("B0002"),
                        OrderUnit.HOUR,
                        "3600",
                        "960",
                        null,
                        dispatch.lines().getFirst().id())),
                null);
        createPurchase(
                works,
                null,
                "社内ナレッジ検索ツールの開発",
                ContractType.CONTRACT_WORK,
                PurchaseStatus.DRAFT,
                null,
                "2027-01-01",
                "2027-03-31",
                dept.get("AI"),
                employeeIds.get("E0009"),
                List.of(purchaseLine("設計・開発一式", null, OrderUnit.LOT, "1800000", "1", null, null)),
                "見積依頼中");

        // 仕入：10 月分は確定（買掛金）、11 月分は事業部が登録した下書き。
        // 10 月分の PG は支払予定日（11/30）に振込済み、オペレーターは未払い（支払予定日を過ぎている）
        var pgOctober = createBill(pg, "2026-10", "2026-10-31", "168", null, true);
        createBill(operator, "2026-10", "2026-10-31", null, "152", true);
        supplierPayments.batch(new SupplierPaymentBatchRequest(LocalDate.of(2026, 11, 30), List.of(pgOctober)));
        createBill(pg, "2026-11", "2026-11-30", "185.5", null, false);
        createBill(operator, "2026-11", "2026-11-30", null, "160", false);
    }

    /** 発注から仕入を作成し、稼働時間（上下割）または数量（時間単位）を入れて保存、必要なら確定する */
    private UUID createBill(
            UUID purchaseOrderId, String month, String billDate, String workHours, String hours, boolean confirm) {
        var draft = bills.generate(new SupplierBillGenerateRequest(purchaseOrderId, month));
        var lines = draft.lines().stream()
                .map(l -> new SupplierBillLineRequest(
                        l.id(),
                        l.purchaseLineId(),
                        l.item(),
                        l.unit(),
                        l.unitPrice(),
                        hours != null && l.unit() == OrderUnit.HOUR ? new BigDecimal(hours) : l.quantity(),
                        l.taxCategory(),
                        l.lowerHours() != null && workHours != null ? new BigDecimal(workHours) : null,
                        null))
                .toList();
        var saved = bills.update(
                draft.id(),
                new SupplierBillRequest(
                        purchaseOrderId,
                        month,
                        LocalDate.parse(billDate),
                        "INV-" + month.replace("-", "") + "-"
                                + draft.number().substring(draft.number().length() - 2),
                        null,
                        TaxRounding.DOWN,
                        lines,
                        List.of(),
                        null,
                        draft.version()));
        if (confirm) bills.confirm(saved.id(), saved.version());
        return saved.id();
    }

    /** 下書きで登録し、発注済みのものは承認したことにする（発注日は指定の日） */
    private UUID createPurchase(
            UUID partnerId,
            UUID salesOrderId,
            String title,
            ContractType contractType,
            PurchaseStatus status,
            String orderDate,
            String start,
            String end,
            UUID deptId,
            UUID ownerId,
            List<PurchaseLineRequest> lines,
            String note) {
        var r = purchase(
                partnerId, salesOrderId, title, contractType, status, start, end, deptId, ownerId, lines, note);
        // 注文書の宛先は発注先の主担当
        var contactId = contacts.findAllByPartnerId(r.partnerId()).stream()
                .filter(PartnerContact::isPrimary)
                .map(PartnerContact::getId)
                .findFirst()
                .orElse(null);
        var draft = new PurchaseRequest(
                r.partnerId(),
                contactId,
                r.salesOrderId(),
                r.title(),
                r.contractType(),
                PurchaseStatus.DRAFT,
                r.startDate(),
                r.endDate(),
                r.deptId(),
                r.ownerId(),
                r.currency(),
                r.lines(),
                r.files(),
                r.closingDay(),
                r.paymentMonth(),
                r.paymentDay(),
                r.note(),
                r.version());
        var created = purchases.create(draft);
        if (r.status() != PurchaseStatus.DRAFT)
            purchases.approveDirectly(created.id(), LocalDate.parse(orderDate), null);
        return created.id();
    }

    private static PurchaseRequest purchase(
            UUID partnerId,
            UUID salesOrderId,
            String title,
            ContractType contractType,
            PurchaseStatus status,
            String start,
            String end,
            UUID deptId,
            UUID ownerId,
            List<PurchaseLineRequest> lines,
            String note) {
        return new PurchaseRequest(
                partnerId,
                null,
                salesOrderId,
                title,
                contractType,
                status,
                LocalDate.parse(start),
                LocalDate.parse(end),
                deptId,
                ownerId,
                null,
                lines,
                null,
                null,
                null,
                null,
                note,
                null);
    }

    private static PurchaseLineRequest purchaseLine(
            String item,
            UUID employeeId,
            OrderUnit unit,
            String unitPrice,
            String quantity,
            String[] range,
            UUID salesLineId) {
        return new PurchaseLineRequest(
                null,
                item,
                employeeId,
                unit,
                new BigDecimal(unitPrice),
                new BigDecimal(quantity),
                null,
                null,
                range == null ? Settlement.NONE : Settlement.RANGE,
                range == null ? null : new BigDecimal("140"),
                range == null ? null : new BigDecimal("180"),
                range == null ? null : new BigDecimal(range[0]),
                range == null ? null : new BigDecimal(range[1]),
                salesLineId,
                null);
    }

    /** 自社情報（請求書の発行者） */
    private void demoCompany() {
        company.save(new CompanyRequest(
                "株式会社ソラーク",
                "T1234567890123",
                "100-0005",
                "東京都千代田区丸の内 1-1-1 丸の内ビル 10F",
                "03-1234-5678",
                List.of(new CompanyBankAccountDto("みずほ銀行", "丸の内支店", BankAccountType.ORDINARY, "1234567", "カ）ソラーク")),
                // 振込元（全銀 総合振込データ）：みずほ銀行 丸の内中央支店
                new PayerAccountDto("1234567890", "カ）ソラーク", "0001", "", "004", "", BankAccountType.ORDINARY, "1234567"),
                new BigDecimal("660"),
                null,
                null,
                null));
    }

    /** 演示用の請求書：基幹システム保守・開発支援の 10 月分（稼働時間を入れて確定、入金済み）と 11 月分（下書き） */
    private void demoInvoices(UUID orderId) {
        var october = invoices.generate(new GenerateRequest("2026-10", List.of(orderId)))
                .getFirst();
        // SE 185h（上限 180h を 5h 超過）、PG 130h（下限 140h に 10h 不足）
        var updated = invoices.update(october.id(), withHours(october, "185", "130"));
        var issued = invoices.issue(updated.id(), updated.version());
        // 11/30 に入金：振込手数料 660 円を差し引いた額で入金済み
        var fee = new BigDecimal("660");
        payments.create(new PaymentRequest(
                issued.partnerId(),
                LocalDate.of(2026, 11, 30),
                issued.total().subtract(fee),
                issued.currency(),
                PaymentMethod.TRANSFER,
                null,
                List.of(new AllocationRequest(issued.id(), issued.total().subtract(fee), fee)),
                null));
        invoices.generate(new GenerateRequest("2026-11", List.of(orderId)));
    }

    private static InvoiceRequest withHours(InvoiceResponse r, String... hours) {
        var lines = new ArrayList<InvoiceLineRequest>();
        for (int i = 0; i < r.lines().size(); i++) {
            var l = r.lines().get(i);
            lines.add(new InvoiceLineRequest(
                    l.id(),
                    l.orderLineId(),
                    l.item(),
                    l.unit(),
                    l.unitPrice(),
                    l.quantity(),
                    l.taxCategory(),
                    new BigDecimal(hours[i]),
                    l.note()));
        }
        return new InvoiceRequest(
                r.partnerId(),
                r.contactId(),
                r.orderId(),
                r.title(),
                r.billingMonth(),
                r.invoiceDate(),
                r.dueDate(),
                r.currency(),
                lines,
                r.note(),
                r.version());
    }

    private UUID project(
            String name,
            ProjectType type,
            ProjectStatus status,
            UUID partnerId,
            UUID deptId,
            UUID managerId,
            String start,
            String end,
            String note) {
        return projects.create(new ProjectRequest(
                        name,
                        type,
                        status,
                        partnerId,
                        deptId,
                        managerId,
                        LocalDate.parse(start),
                        end == null ? null : LocalDate.parse(end),
                        note,
                        null))
                .id();
    }

    private static OrderRequest order(
            UUID projectId,
            UUID partnerId,
            String title,
            ContractType type,
            OrderStatus status,
            String orderDate,
            String start,
            String end,
            UUID deptId,
            UUID ownerId,
            String customerOrderNo,
            List<OrderLineRequest> lines,
            String note) {
        return new OrderRequest(
                projectId,
                partnerId,
                title,
                type,
                status,
                orderDate == null ? null : LocalDate.parse(orderDate),
                LocalDate.parse(start),
                LocalDate.parse(end),
                deptId,
                ownerId,
                customerOrderNo,
                null,
                lines,
                null,
                note,
                null);
    }

    /** 精算条件（上下割 140〜180 時間）。null は精算なし */
    private static String[] range(String excess, String deduction) {
        return new String[] {excess, deduction};
    }

    private static OrderLineRequest line(
            String item, UUID employeeId, OrderUnit unit, String unitPrice, String quantity, String[] range) {
        return new OrderLineRequest(
                null,
                item,
                employeeId,
                unit,
                new BigDecimal(unitPrice),
                new BigDecimal(quantity),
                null,
                null,
                range == null ? Settlement.NONE : Settlement.RANGE,
                range == null ? null : new BigDecimal("140"),
                range == null ? null : new BigDecimal("180"),
                range == null ? null : new BigDecimal(range[0]),
                range == null ? null : new BigDecimal(range[1]),
                null);
    }

    /** 演示用の振込口座（先頭の 6 人）。名称は金融機関マスタ（迁移 V4）と同じ */
    private static BankAccountRequest demoBankAccount(int i, String kana) {
        var banks = List.of(
                new String[] {"0001", "みずほ銀行", "001", "東京営業部"},
                new String[] {"0005", "三菱ＵＦＪ銀行", "135", "渋谷"},
                new String[] {"0009", "三井住友銀行", "220", "神田駅前"},
                new String[] {"9900", "ゆうちょ銀行", "018", "〇一八"});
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

    private SysUser user(String username, String name, List<UUID> roleIds) {
        var u = new SysUser(username, passwordPolicy.encode(viewerPassword), name, UserStatus.ACTIVE);
        u.update(name, username + "@example.com", null, roleIds, UserStatus.ACTIVE);
        return users.save(u);
    }

    private Role role(String code, String name, String description, String... permissions) {
        return roles.save(new Role(code, name, description, Set.of(permissions)));
    }

    private void rule(
            UUID deptId,
            boolean includeChildren,
            UUID positionId,
            boolean andAbove,
            Set<EmployeeType> types,
            Role role,
            String note) {
        roleRules.save(new RoleRule(
                new RuleConditions(deptId, includeChildren, positionId, andAbove, types), role.getId(), note));
    }
}
