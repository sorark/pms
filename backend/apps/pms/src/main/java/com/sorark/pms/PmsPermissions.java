package com.sorark.pms;

import static com.sorark.raku.system.permission.PermissionGroup.item;

import com.sorark.raku.system.permission.PermissionGroup;
import com.sorark.raku.system.permission.PermissionProvider;
import java.util.List;
import java.util.stream.Stream;
import org.springframework.stereotype.Component;

/** PMS 的权限码（文案见 messages*.properties）。角色管理页面中分配。 */
@Component
public class PmsPermissions implements PermissionProvider {

    public static final String DEPT_EDIT = "dept:edit";
    public static final String POSITION_EDIT = "position:edit";
    public static final String EMPLOYEE_VIEW = "employee:view";
    public static final String EMPLOYEE_EDIT = "employee:edit";
    /** 振込口座の参照・登録・変更（敏感な情報のため社員の閲覧・編集とは別） */
    public static final String EMPLOYEE_BANK = "employee:bank";

    /** 社員の原価単価（プロジェクトの労務費の計算に使う）の参照・編集 */
    public static final String EMPLOYEE_COST = "employee:cost";

    public static final String PAYROLL_VIEW = "payroll:view";
    public static final String PAYROLL_EDIT = "payroll:edit";

    public static final String PARTNER_VIEW = "partner:view";
    public static final String PARTNER_EDIT = "partner:edit";
    /** 取引先の振込口座（支払先）の参照・登録・変更 */
    public static final String PARTNER_BANK = "partner:bank";

    /** プロジェクト（案件）：受注の上位 */
    public static final String PROJECT_VIEW = "project:view";

    public static final String PROJECT_EDIT = "project:edit";
    public static final String ORDER_VIEW = "order:view";
    public static final String ORDER_EDIT = "order:edit";
    /** 受注の承認（見込み → 受注）。承認者は受注の部署の承認者（DeptApprovers） */
    public static final String ORDER_APPROVE = "order:approve";

    public static final String PURCHASE_VIEW = "purchase:view";
    public static final String PURCHASE_EDIT = "purchase:edit";
    /** 発注の承認（第 2 阶段で使用） */
    public static final String PURCHASE_APPROVE = "purchase:approve";

    /** 買掛金・支払の参照 */
    public static final String PAYABLE_VIEW = "payable:view";
    /** 仕入の確定・下書きに戻す、支払の登録・全銀データ（経理。全銀データは partner:bank も必要） */
    public static final String PAYABLE_EDIT = "payable:edit";

    /** 月度粗利の参照（売上・原価・粗利。部署・受注をまたぐ経営情報） */
    public static final String PROFIT_VIEW = "profit:view";

    public static final String INVOICE_VIEW = "invoice:view";
    /** 請求書（下書き）の作成・編集・削除 */
    public static final String INVOICE_EDIT = "invoice:edit";
    /** 請求書の確定（発行）・取消 */
    public static final String INVOICE_ISSUE = "invoice:issue";
    /** 入金の登録・消込（参照は invoice:view） */
    public static final String PAYMENT_EDIT = "payment:edit";
    /** 自社情報（請求書の発行者情報）の変更 */
    public static final String COMPANY_EDIT = "company:edit";
    /** 作業時間：全員の作業表の参照（本人の分は権限不要） */
    public static final String WORKTIME_VIEW = "worktime:view";
    /** 作業時間：代理入力・代理提出 */
    public static final String WORKTIME_EDIT = "worktime:edit";
    /** 作業時間：作業表の承認・承認済みの差し戻し */
    public static final String WORKTIME_APPROVE = "worktime:approve";
    /** 年休：全員の年休の参照（本人の分は権限不要） */
    public static final String LEAVE_VIEW = "leave:view";
    /** 年休：付与の追加・調整 */
    public static final String LEAVE_EDIT = "leave:edit";
    /** 会社カレンダー：休日の登録・変更（参照は登录即可） */
    public static final String CALENDAR_EDIT = "calendar:edit";
    /** 経費精算：全員の申請の参照（本人の分は権限不要） */
    public static final String EXPENSE_VIEW = "expense:view";
    /** 経費精算：申請の承認 */
    public static final String EXPENSE_APPROVE = "expense:approve";
    /** 経費精算：承認済みの確認・差し戻し（経理。第 2 阶段で支払も） */
    public static final String EXPENSE_PAY = "expense:pay";

    /**
     * 角色管理画面中按菜单组分节、按菜单顺序（业务流程）排列（分类名与菜单组相同，见 {@code permission.section.*}）。
     */
    @Override
    public List<PermissionGroup> permissionGroups() {
        return Stream.of(
                        PermissionGroup.section(
                                "permission.section.project",
                                PermissionGroup.of(
                                        "project",
                                        "permission.project",
                                        item(PROJECT_VIEW, "permission.view"),
                                        item(PROJECT_EDIT, "permission.edit"))),
                        PermissionGroup.section(
                                "permission.section.sales",
                                PermissionGroup.of(
                                        "order",
                                        "permission.order",
                                        item(ORDER_VIEW, "permission.view"),
                                        item(ORDER_EDIT, "permission.edit"),
                                        item(ORDER_APPROVE, "permission.approve")),
                                PermissionGroup.of(
                                        "invoice",
                                        "permission.invoice",
                                        item(INVOICE_VIEW, "permission.view"),
                                        item(INVOICE_EDIT, "permission.edit"),
                                        item(INVOICE_ISSUE, "permission.invoiceIssue"),
                                        item(PAYMENT_EDIT, "permission.payment"))),
                        PermissionGroup.section(
                                "permission.section.purchasing",
                                PermissionGroup.of(
                                        "purchase",
                                        "permission.purchase",
                                        item(PURCHASE_VIEW, "permission.view"),
                                        item(PURCHASE_EDIT, "permission.edit"),
                                        item(PURCHASE_APPROVE, "permission.approve")),
                                PermissionGroup.of(
                                        "payable",
                                        "permission.payable",
                                        item(PAYABLE_VIEW, "permission.view"),
                                        item(PAYABLE_EDIT, "permission.payableEdit"))),
                        PermissionGroup.section(
                                "permission.section.worktime",
                                PermissionGroup.of(
                                        "worktime",
                                        "permission.worktime",
                                        item(WORKTIME_VIEW, "permission.view"),
                                        item(WORKTIME_EDIT, "permission.worktimeEdit"),
                                        item(WORKTIME_APPROVE, "permission.approve"))),
                        PermissionGroup.section(
                                "permission.section.expense",
                                PermissionGroup.of(
                                        "expense",
                                        "permission.expense",
                                        item(EXPENSE_VIEW, "permission.view"),
                                        item(EXPENSE_APPROVE, "permission.approve"),
                                        item(EXPENSE_PAY, "permission.expensePay"))),
                        PermissionGroup.section(
                                "permission.section.analytics",
                                PermissionGroup.of(
                                        "profit", "permission.profit", item(PROFIT_VIEW, "permission.view"))),
                        PermissionGroup.section(
                                "permission.section.personnel",
                                PermissionGroup.of(
                                        "employee",
                                        "permission.employee",
                                        item(EMPLOYEE_VIEW, "permission.view"),
                                        item(EMPLOYEE_EDIT, "permission.edit"),
                                        item(EMPLOYEE_BANK, "permission.employeeBank"),
                                        item(EMPLOYEE_COST, "permission.employeeCost")),
                                PermissionGroup.of(
                                        "leave",
                                        "permission.leave",
                                        item(LEAVE_VIEW, "permission.view"),
                                        item(LEAVE_EDIT, "permission.leaveEdit"))),
                        PermissionGroup.section(
                                "permission.section.payroll",
                                PermissionGroup.of(
                                        "payroll",
                                        "permission.payroll",
                                        item(PAYROLL_VIEW, "permission.view"),
                                        item(PAYROLL_EDIT, "permission.edit"))),
                        PermissionGroup.section(
                                "permission.section.master",
                                // 部署、役職的一览登录即可查看（社員画面的选项也要用），只控制维护
                                PermissionGroup.of("dept", "permission.dept", item(DEPT_EDIT, "permission.edit")),
                                PermissionGroup.of(
                                        "position", "permission.position", item(POSITION_EDIT, "permission.edit")),
                                PermissionGroup.of(
                                        "partner",
                                        "permission.partner",
                                        item(PARTNER_VIEW, "permission.view"),
                                        item(PARTNER_EDIT, "permission.edit"),
                                        item(PARTNER_BANK, "permission.partnerBank")),
                                PermissionGroup.of(
                                        "company", "permission.company", item(COMPANY_EDIT, "permission.edit")),
                                PermissionGroup.of(
                                        "calendar", "permission.calendar", item(CALENDAR_EDIT, "permission.edit"))))
                .flatMap(List::stream)
                .toList();
    }
}
