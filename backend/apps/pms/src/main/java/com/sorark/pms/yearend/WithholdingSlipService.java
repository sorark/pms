package com.sorark.pms.yearend;

import com.sorark.pms.PmsPermissions;
import com.sorark.pms.company.CompanyService;
import com.sorark.pms.dept.DeptService;
import com.sorark.pms.employee.Employee;
import com.sorark.pms.employee.EmployeeRepository;
import com.sorark.pms.payroll.PayrollRun;
import com.sorark.pms.payroll.PayrollRunRepository;
import com.sorark.pms.payroll.Payslip;
import com.sorark.pms.payroll.PayslipLine;
import com.sorark.pms.payroll.PayslipRepository;
import com.sorark.pms.payroll.PriorPaymentService;
import com.sorark.pms.position.Position;
import com.sorark.pms.position.PositionRepository;
import com.sorark.pms.salary.EmployeeSalaryRepository;
import com.sorark.pms.salary.TaxColumn;
import com.sorark.raku.core.error.ApiException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Function;
import java.util.function.Predicate;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 給与所得の源泉徴収票（受給者交付用）。対象は支給日がその年の給与明細のある社員（年の途中の退職者を含む）。
 *
 * <p>年末調整した社員（12 月の給与で精算した計算結果がある）は計算結果と確定した申告から、それ以外は支払金額・源泉徴収税額・社会保険料等だけを記載する。
 * 人事（payroll:view）はいつでも（給与計算の確定前は透かし入り）、本人はその年の給与計算がすべて確定した後に見られる
 */
@Service
@Transactional(readOnly = true)
public class WithholdingSlipService {

    /** PDF のファイル名と内容 */
    public record Pdf(String filename, byte[] content) {}

    private final EmployeeRepository employees;
    private final PositionRepository positions;
    private final PayslipRepository payslips;
    private final PayrollRunRepository runs;
    private final EmployeeSalaryRepository salaries;
    private final YearEndRepository declarations;
    private final YearEndResultRepository results;
    private final DeptService deptService;
    private final CompanyService company;
    private final WithholdingSlipPdfRenderer renderer;
    private final PriorPaymentService priorPayments;

    public WithholdingSlipService(
            EmployeeRepository employees,
            PositionRepository positions,
            PayslipRepository payslips,
            PayrollRunRepository runs,
            EmployeeSalaryRepository salaries,
            YearEndRepository declarations,
            YearEndResultRepository results,
            DeptService deptService,
            CompanyService company,
            WithholdingSlipPdfRenderer renderer,
            PriorPaymentService priorPayments) {
        this.priorPayments = priorPayments;
        this.employees = employees;
        this.positions = positions;
        this.payslips = payslips;
        this.runs = runs;
        this.salaries = salaries;
        this.declarations = declarations;
        this.results = results;
        this.deptService = deptService;
        this.company = company;
        this.renderer = renderer;
    }

    /** 源泉徴収票を出せるか：その年の給与明細があり、人事（payroll:view）でなければ給与計算がすべて確定している */
    public boolean available(UUID employeeId, int year) {
        var paid = paidIn(year, List.of(employeeId)).get(employeeId);
        return paid != null
                && (permitted(PmsPermissions.PAYROLL_VIEW)
                        || paid.stream().noneMatch(p -> p.run().isDraft()));
    }

    /** 1 人分。本人または payroll:view */
    public Pdf pdf(UUID employeeId, int year) {
        var e = employees.findById(employeeId).orElseThrow(() -> ApiException.notFound("error.employeeNotFound"));
        var hr = permitted(PmsPermissions.PAYROLL_VIEW);
        if (!hr && !isSelf(e)) throw new ApiException(HttpStatus.FORBIDDEN, "error.forbidden");
        var paid = paidIn(year, List.of(employeeId)).get(employeeId);
        if (paid == null) throw ApiException.notFound("error.withholdingSlipNoPay");
        if (!hr && paid.stream().anyMatch(p -> p.run().isDraft()))
            throw ApiException.conflict("error.withholdingSlipNotReady");
        var slip = slip(e, year, paid);
        return new Pdf(filename(year, e.getCode() + "_" + e.getName()), renderer.render(List.of(slip)));
    }

    /** まとめて（payroll:view）：支給日がその年の給与明細のある社員（部署は下位を含む）を社員コード順に 1 人 1 ページ */
    public Pdf pdfAll(int year, UUID deptId) {
        var depts = deptId == null ? null : deptService.selfAndDescendants(deptId);
        var paid = paidIn(year, null);
        var list = employees.findAllById(paid.keySet()).stream()
                .filter(e -> depts == null || depts.contains(e.getDeptId()))
                .sorted(Comparator.comparing(Employee::getCode))
                .map(e -> slip(e, year, paid.get(e.getId())))
                .toList();
        if (list.isEmpty()) throw ApiException.notFound("error.withholdingSlipNoPay");
        return new Pdf(filename(year, "一覧"), renderer.render(list));
    }

    // ---------------------------------------------------------------- 内容

    private record Paid(Payslip slip, PayrollRun run) {}

    /** 支給日がその年の給与明細（社員ごと）。employeeIds が null なら全員 */
    private Map<UUID, List<Paid>> paidIn(int year, List<UUID> employeeIds) {
        var yearRuns = runs.findAll().stream()
                .filter(r -> r.getPayDate().getYear() == year)
                .collect(Collectors.toMap(PayrollRun::getId, Function.identity()));
        if (yearRuns.isEmpty()) return Map.of();
        var map = new HashMap<UUID, List<Paid>>();
        for (var s : payslips.findByRunIdIn(yearRuns.keySet())) {
            if (employeeIds != null && !employeeIds.contains(s.getEmployeeId())) continue;
            map.computeIfAbsent(s.getEmployeeId(), k -> new ArrayList<>()).add(new Paid(s, yearRuns.get(s.getRunId())));
        }
        return map;
    }

    private WithholdingSlip slip(Employee e, int year, List<Paid> paid) {
        paid = paid.stream()
                .sorted(Comparator.comparing((Paid p) -> p.run().getPayDate()))
                .toList();
        var confirmed = paid.stream().noneMatch(p -> p.run().isDraft());
        var last = paid.getLast().slip();
        var otsu = salaries.findById(last.getSalaryId())
                .map(s -> s.getTaxColumn() == TaxColumn.OTSU)
                .orElse(false);
        var position = e.getPositionId() == null
                ? null
                : positions.findById(e.getPositionId()).map(Position::getName).orElse(null);
        var hired = e.getHireDate() != null && e.getHireDate().getYear() == year ? e.getHireDate() : null;
        var retired = e.getRetireDate() != null
                        && e.getRetireDate().getYear() == year
                        && e.getRetireDate().isBefore(LocalDate.of(year, 12, 31))
                ? e.getRetireDate()
                : null;
        var c = company.get();

        // 年末調整の計算結果（給与 2,000 万円超などで対象外のものは使わない）
        var result = results
                .findByPayslipIdIn(paid.stream().map(p -> p.slip().getId()).toList())
                .stream()
                .filter(r -> r.getExcluded() == null)
                .max(Comparator.comparing(YearEndResult::getCreatedAt))
                .orElse(null);
        var declaration = result == null
                ? null
                : declarations.findById(result.getDeclarationId()).orElse(null);
        var rules = YearEndRules.of(year).orElse(null);
        var adjusted = result != null && declaration != null && rules != null;

        var remarks = new ArrayList<String>();
        Family family = adjusted ? family(rules, year, yen(result.getTotalIncome()), declaration) : Family.EMPTY;
        if (adjusted) {
            remarks.addAll(family.remarks());
            if (yen(declaration.getLifeNewGeneral()) > 0 && family.young()) remarks.add("租税特別措置法第41条の15の5第1項適用");
            if (yen(declaration.getPrevPayment()) > 0)
                remarks.add("前職分 "
                        + (declaration.getPrevCompany() == null ? "" : declaration.getPrevCompany() + " ")
                        + "支払金額 " + amount(declaration.getPrevPayment())
                        + "円 源泉徴収税額 " + amount(declaration.getPrevTax())
                        + "円 社会保険料等 " + amount(declaration.getPrevSocialInsurance()) + "円");
        }
        if (hired != null && retired != null) remarks.add("中途就");

        long payment;
        long tax;
        long social;
        if (adjusted) {
            payment = yen(result.getSalary());
            tax = yen(result.getAnnualTax());
            social = yen(result.getSocialInsurance());
        } else {
            var lines = paid.stream().flatMap(p -> p.slip().getLines().stream()).toList();
            payment = paid.stream()
                    .map(p -> p.slip().getTaxable())
                    .reduce(BigDecimal.ZERO, BigDecimal::add)
                    .setScale(0, RoundingMode.DOWN)
                    .longValueExact();
            tax = sum(lines, l -> "INCOME_TAX".equals(l.code()));
            social = sum(lines, l -> PayslipLine.SOCIAL.contains(l.code()));
            // 導入前の給与支払実績（年末調整した場合は計算結果に含まれている）
            var prior = priorPayments.totals(e.getId(), year);
            payment += yen(prior.taxable());
            tax += yen(prior.incomeTax());
            social += yen(prior.socialInsurance());
        }
        Long housingAvailable = null;
        if (adjusted) {
            var requested = yen(declaration.getHousingLoanCredit());
            var applied = yen(result.getHousingLoanCredit());
            if (requested > applied) housingAvailable = requested;
        }

        return new WithholdingSlip(
                year,
                confirmed,
                adjusted,
                e.getCode(),
                e.getPostalCode(),
                e.getAddress(),
                e.getName(),
                e.getNameKana(),
                position,
                e.getBirthDate(),
                hired != null && retired == null ? hired : null,
                retired,
                payment,
                adjusted ? yen(result.getAdjustedIncome()) : null,
                adjusted ? yen(result.getDeductionTotal()) : null,
                tax,
                family.spouse(),
                family.spouseElderly(),
                adjusted ? yen(result.getSpouseDeduction()) : null,
                family.specific(),
                family.elderlyCohabiting(),
                family.elderly(),
                family.otherDependents(),
                family.specificRelatives(),
                family.under16(),
                family.specialDisabledCohabiting(),
                family.specialDisabled(),
                family.otherDisabled(),
                family.nonResidents(),
                social,
                adjusted ? yen(declaration.getSmallBusiness()) : null,
                adjusted ? yen(result.getLifeInsurance()) : null,
                adjusted ? yen(result.getEarthquakeInsurance()) : null,
                adjusted ? yen(result.getHousingLoanCredit()) : null,
                adjusted ? yen(declaration.getLifeNewGeneral()) : null,
                adjusted ? yen(declaration.getLifeOldGeneral()) : null,
                adjusted ? yen(declaration.getLifeCareMedical()) : null,
                adjusted ? yen(declaration.getLifeNewPension()) : null,
                adjusted ? yen(declaration.getLifeOldPension()) : null,
                adjusted ? yen(declaration.getOldLongTerm()) : null,
                adjusted ? yen(result.getBasicDeduction()) : null,
                adjusted ? yen(result.getIncomeAdjustment()) : null,
                adjusted ? yen(result.getSpecificRelative()) : null,
                housingAvailable,
                family.spouseName(),
                family.spouseIncome(),
                family.dependents(),
                family.children(),
                e.getBirthDate() != null && YearEndCalculator.age(e.getBirthDate(), LocalDate.of(year, 12, 31)) < 18,
                otsu,
                adjusted ? declaration.getSelfDisability() : Disability.NONE,
                adjusted ? declaration.getWidow() : WidowStatus.NONE,
                adjusted && declaration.isWorkingStudent(),
                List.copyOf(remarks),
                joinAddress(c.postalCode(), c.address()),
                c.name(),
                c.phone());
    }

    // ---------------------------------------------------------------- 配偶者・扶養親族の区分

    /** 配偶者・扶養親族の人数と氏名欄（年税額の計算と同じ区分）。氏名欄は 4 人まで、5 人目以降は摘要 */
    record Family(
            boolean spouse,
            boolean spouseElderly,
            WithholdingSlip.Person spouseName,
            Long spouseIncome,
            int specific,
            int elderlyCohabiting,
            int elderly,
            int otherDependents,
            int specificRelatives,
            int under16,
            int specialDisabledCohabiting,
            int specialDisabled,
            int otherDisabled,
            int nonResidents,
            List<WithholdingSlip.Person> dependents,
            List<WithholdingSlip.Person> children,
            List<String> remarks,
            /** 23 歳未満の扶養親族がいる（生命保険料控除の特例） */
            boolean young) {

        static final Family EMPTY = new Family(
                false, false, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, List.of(), List.of(), List.of(), false);
    }

    /** 特定親族特別控除の額に応じた区分（居住者。非居住者は +1） */
    private static final long[] SPECIFIC_AMOUNTS = {
        630_000, 610_000, 510_000, 410_000, 310_000, 210_000, 110_000, 60_000, 30_000
    };

    static Family family(YearEndRules rules, int year, long totalIncome, YearEndDeclaration d) {
        var yearEnd = LocalDate.of(year, 12, 31);
        var deps = d.getDependents();
        var spouse = deps.stream()
                .filter(x -> x.relation() == DependentRelation.SPOUSE)
                .findFirst()
                .orElse(null);

        var counts = new int[10]; // specific, elderlyCohabiting, elderly, other, specificRelatives, under16, spDisCoh,
        // spDis, otherDis, nonResidents
        var dependents = new ArrayList<WithholdingSlip.Person>();
        var children = new ArrayList<WithholdingSlip.Person>();
        var young = false;

        // 配偶者：控除対象配偶者（所得 62 万円以下・本人 1,000 万円以下）は「有」、配偶者（特別）控除があれば氏名欄
        boolean hasSpouse = false;
        boolean spouseElderly = false;
        WithholdingSlip.Person spouseName = null;
        Long spouseIncome = null;
        if (spouse != null) {
            var income = yen(spouse.income());
            var elderly = YearEndCalculator.age(spouse.birthDate(), yearEnd) >= 70;
            var deduction = rules.spouse(totalIncome, income, elderly);
            if (deduction > 0) {
                hasSpouse = income <= rules.dependentIncomeLimit;
                spouseElderly = hasSpouse && elderly;
                spouseName = new WithholdingSlip.Person(
                        spouse.name(), spouse.nameKana(), spouse.nonResident() ? "01" : null);
                spouseIncome = income;
                if (spouse.nonResident()) counts[9]++;
            }
            // 同一生計配偶者の障害者
            if (income <= rules.dependentIncomeLimit) countDisability(counts, spouse.disability());
        }

        for (var x : deps) {
            if (x.relation() == DependentRelation.SPOUSE) continue;
            var age = YearEndCalculator.age(x.birthDate(), yearEnd);
            var income = yen(x.income());
            if (income <= rules.dependentIncomeLimit) {
                if (age < 23) young = true;
                countDisability(counts, x.disability());
                if (x.nonResident()) counts[9]++;
                if (age < 16) {
                    counts[5]++;
                    children.add(new WithholdingSlip.Person(x.name(), x.nameKana(), x.nonResident() ? "○" : null));
                    continue;
                }
                if (age >= 19 && age < 23) counts[0]++;
                else if (age >= 70) {
                    counts[2]++;
                    if (x.relation() == DependentRelation.PARENT && x.livingTogether()) counts[1]++;
                } else counts[3]++;
                dependents.add(new WithholdingSlip.Person(x.name(), x.nameKana(), x.nonResident() ? "01" : null));
            } else if (age >= 19 && age < 23) {
                var amount = rules.specificRelative(income);
                if (amount <= 0) continue;
                counts[4]++;
                if (x.nonResident()) counts[9]++;
                var code = 10;
                for (int i = 0; i < SPECIFIC_AMOUNTS.length; i++)
                    if (SPECIFIC_AMOUNTS[i] == amount) code = (i + 1) * 10;
                if (x.nonResident()) code++;
                dependents.add(new WithholdingSlip.Person(x.name(), x.nameKana(), String.valueOf(code)));
            }
        }

        // 5 人目以降は摘要へ
        var remarks = new ArrayList<String>();
        var n = 5;
        for (var p : dependents.subList(Math.min(4, dependents.size()), dependents.size()))
            remarks.add("(" + n++ + ")" + p.name() + (p.category() == null ? "" : " " + p.category()));
        for (var p : children.subList(Math.min(4, children.size()), children.size()))
            remarks.add("(" + n++ + ")" + p.name() + "（年少）" + (p.category() == null ? "" : "（非居住者）"));

        return new Family(
                hasSpouse,
                spouseElderly,
                spouseName,
                spouseIncome,
                counts[0],
                counts[1],
                counts[2],
                counts[3],
                counts[4],
                counts[5],
                counts[6],
                counts[7],
                counts[8],
                counts[9],
                List.copyOf(dependents.subList(0, Math.min(4, dependents.size()))),
                List.copyOf(children.subList(0, Math.min(4, children.size()))),
                List.copyOf(remarks),
                young);
    }

    /** 障害者の数：特別（うち同居）とその他 */
    private static void countDisability(int[] counts, Disability d) {
        switch (d) {
            case SPECIAL_COHABITING -> {
                counts[6]++;
                counts[7]++;
            }
            case SPECIAL -> counts[7]++;
            case GENERAL -> counts[8]++;
            case NONE -> {}
        }
    }

    // ---------------------------------------------------------------- 共通

    private static long sum(List<PayslipLine> lines, Predicate<PayslipLine> filter) {
        return lines.stream()
                .filter(filter)
                .map(PayslipLine::amount)
                .reduce(BigDecimal.ZERO, BigDecimal::add)
                .setScale(0, RoundingMode.DOWN)
                .longValueExact();
    }

    private static long yen(BigDecimal amount) {
        return amount == null ? 0 : amount.setScale(0, RoundingMode.DOWN).longValueExact();
    }

    private static String amount(BigDecimal value) {
        return String.format("%,d", yen(value));
    }

    private static String joinAddress(String postalCode, String address) {
        var parts = new ArrayList<String>();
        if (postalCode != null && !postalCode.isBlank()) parts.add("〒" + postalCode);
        if (address != null && !address.isBlank()) parts.add(address);
        return parts.isEmpty() ? null : String.join(" ", parts);
    }

    /** ファイル名：源泉徴収票_2026_E0005_田中 健太.pdf */
    private static String filename(int year, String suffix) {
        return ("源泉徴収票_" + year + "_" + suffix).replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_") + ".pdf";
    }

    private boolean isSelf(Employee e) {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        return auth != null && e.getUserId() != null && e.getUserId().toString().equals(auth.getName());
    }

    private static boolean permitted(String permission) {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        return auth != null
                && auth.getAuthorities().stream()
                        .map(a -> a.getAuthority())
                        .filter(Objects::nonNull)
                        .anyMatch(a -> permission.equals(a) || "*".equals(a));
    }
}
