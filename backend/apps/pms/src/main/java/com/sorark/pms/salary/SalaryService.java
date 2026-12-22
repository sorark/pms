package com.sorark.pms.salary;

import com.sorark.pms.dept.DeptService;
import com.sorark.pms.employee.Employee;
import com.sorark.pms.employee.EmployeeRepository;
import com.sorark.pms.employee.EmployeeType;
import com.sorark.pms.salary.SalaryDtos.SalaryListQuery;
import com.sorark.pms.salary.SalaryDtos.SalaryListRow;
import com.sorark.pms.salary.SalaryDtos.SalaryRequest;
import com.sorark.pms.salary.SalaryDtos.SalaryResponse;
import com.sorark.raku.core.api.PageResult;
import com.sorark.raku.core.api.Pageables;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.core.error.OptimisticLock;
import com.sorark.raku.core.money.Currencies;
import com.sorark.raku.core.money.Money;
import com.sorark.raku.system.RakuSystemProperties;
import com.sorark.raku.system.user.UserNames;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Currency;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** 給与マスタ（社員の月給の設定、適用開始月で履歴）と給与一覧。正社員・契約社員だけ */
@Service
@Transactional(readOnly = true)
public class SalaryService {

    private static final Set<String> SORTABLE = Set.of("code");

    private final EmployeeSalaryRepository repository;
    private final ResidentTaxRepository residentTaxes;
    private final EmployeeRepository employees;
    private final DeptService depts;
    private final Currencies currencies;
    private final UserNames userNames;
    private final RakuSystemProperties system;
    private final Clock clock;

    public SalaryService(
            EmployeeSalaryRepository repository,
            ResidentTaxRepository residentTaxes,
            EmployeeRepository employees,
            DeptService depts,
            Currencies currencies,
            UserNames userNames,
            RakuSystemProperties system,
            Clock clock) {
        this.repository = repository;
        this.residentTaxes = residentTaxes;
        this.employees = employees;
        this.depts = depts;
        this.currencies = currencies;
        this.userNames = userNames;
        this.system = system;
        this.clock = clock;
    }

    /** 社員の給与設定の履歴（新しい適用開始月から）。各行に適用終了月（次の設定の前月）を付ける */
    public List<SalaryResponse> list(UUID employeeId) {
        employee(employeeId);
        var salaries = repository.findByEmployeeIdOrderByStartMonthDesc(employeeId);
        var names = userNames.of(salaries);
        var result = new ArrayList<SalaryResponse>();
        YearMonth next = null;
        for (var s : salaries) {
            result.add(SalaryResponse.from(s, next == null ? null : next.minusMonths(1), names));
            next = YearMonth.from(s.getStartMonth());
        }
        return result;
    }

    @Transactional
    public SalaryResponse create(UUID employeeId, SalaryRequest r) {
        eligible(employee(employeeId));
        var values = values(r);
        if (repository.existsByEmployeeIdAndStartMonth(employeeId, values.startMonth()))
            throw ApiException.conflict("error.salaryExists").withField("startMonth");
        repository.save(new EmployeeSalary(employeeId, values));
        repository.flush();
        return find(employeeId, values.startMonth());
    }

    @Transactional
    public SalaryResponse update(UUID employeeId, UUID id, SalaryRequest r) {
        var salary = salary(employeeId, id);
        OptimisticLock.check(r.version(), salary.getVersion());
        var values = values(r);
        if (repository.existsByEmployeeIdAndStartMonthAndIdNot(employeeId, values.startMonth(), id))
            throw ApiException.conflict("error.salaryExists").withField("startMonth");
        salary.update(values);
        repository.flush();
        return find(employeeId, values.startMonth());
    }

    @Transactional
    public void delete(UUID employeeId, UUID id, long version) {
        var salary = salary(employeeId, id);
        OptimisticLock.check(version, salary.getVersion());
        repository.delete(salary);
    }

    /**
     * 給与一覧：対象月に在籍している正社員・契約社員と、その月に適用される給与設定・住民税（社員番号順）
     */
    public PageResult<SalaryListRow> overview(SalaryListQuery q) {
        var month = month(q.month());
        var page = employees.findAll(spec(q, month), Pageables.of(q.page(), q.pageSize(), "code.asc", SORTABLE));
        var ids = page.getContent().stream().map(Employee::getId).toList();
        var current = new HashMap<UUID, EmployeeSalary>();
        if (!ids.isEmpty())
            for (var s :
                    repository.findByEmployeeIdInAndStartMonthLessThanEqualOrderByStartMonthDesc(ids, month.atDay(1)))
                current.putIfAbsent(s.getEmployeeId(), s);
        Map<UUID, ResidentTax> taxes = new HashMap<>();
        if (!ids.isEmpty())
            for (var t : residentTaxes.findByEmployeeIdInAndFiscalYear(ids, ResidentTax.fiscalYearOf(month)))
                taxes.put(t.getEmployeeId(), t);
        return PageResult.of(page, e -> row(e, current.get(e.getId()), taxes.get(e.getId()), month));
    }

    private static SalaryListRow row(Employee e, EmployeeSalary s, ResidentTax t, YearMonth month) {
        var taxAmount = t == null ? null : Money.scaled(t.amountFor(month), t.getCurrency());
        if (s == null)
            return new SalaryListRow(
                    e.getId(),
                    e.getCode(),
                    e.getName(),
                    e.getType(),
                    e.getDeptId(),
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    taxAmount,
                    t == null ? null : t.getCurrency());
        var c = s.getCurrency();
        return new SalaryListRow(
                e.getId(),
                e.getCode(),
                e.getName(),
                e.getType(),
                e.getDeptId(),
                s.getId(),
                YearMonth.from(s.getStartMonth()).toString(),
                Money.scaled(s.getBaseSalary(), c),
                Money.scaled(allowanceTotal(s), c),
                s.getIncludedHours(),
                s.getFixedOvertimePay() == null ? null : Money.scaled(s.getFixedOvertimePay(), c),
                Money.scaled(monthlyTotal(s), c),
                s.getHealthStandard() == null ? null : Money.scaled(s.getHealthStandard(), c),
                s.getPensionStandard() == null ? null : Money.scaled(s.getPensionStandard(), c),
                s.getTaxColumn(),
                s.getDependents(),
                taxAmount,
                c);
    }

    private Specification<Employee> spec(SalaryListQuery q, YearMonth month) {
        var specs = new ArrayList<Specification<Employee>>();
        var types = List.of(EmployeeType.REGULAR, EmployeeType.CONTRACT);
        if (q.type() != null && !q.type().isBlank()) {
            EmployeeType type;
            try {
                type = EmployeeType.from(q.type());
            } catch (IllegalArgumentException ex) {
                throw ApiException.badRequest("error.badRequest");
            }
            types = types.contains(type) ? List.of(type) : List.of();
        }
        var allowedTypes = types;
        specs.add((root, query, cb) ->
                allowedTypes.isEmpty() ? cb.disjunction() : root.get("type").in(allowedTypes));
        var first = month.atDay(1);
        var last = month.atEndOfMonth();
        specs.add((root, query, cb) ->
                cb.or(cb.isNull(root.get("hireDate")), cb.lessThanOrEqualTo(root.get("hireDate"), last)));
        specs.add((root, query, cb) ->
                cb.or(cb.isNull(root.get("retireDate")), cb.greaterThanOrEqualTo(root.get("retireDate"), first)));
        if (q.keyword() != null && !q.keyword().isBlank()) {
            var like = "%" + q.keyword().trim().toLowerCase(Locale.ROOT) + "%";
            specs.add((root, query, cb) -> cb.or(
                    cb.like(cb.lower(root.get("code")), like),
                    cb.like(cb.lower(root.get("name")), like),
                    cb.like(cb.lower(root.get("nameKana")), like)));
        }
        if (q.deptId() != null) {
            var deptIds = depts.selfAndDescendants(q.deptId());
            specs.add((root, query, cb) -> root.get("deptId").in(deptIds));
        }
        return Specification.allOf(specs);
    }

    /** 手当の合計 */
    static BigDecimal allowanceTotal(EmployeeSalary s) {
        return s.getAllowances().stream().map(SalaryAllowance::amount).reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    /** 月額合計 = 基本給 + 手当 + 固定残業代 */
    static BigDecimal monthlyTotal(EmployeeSalary s) {
        var total = s.getBaseSalary().add(allowanceTotal(s));
        return s.getFixedOvertimePay() == null ? total : total.add(s.getFixedOvertimePay());
    }

    private EmployeeSalary.Values values(SalaryRequest r) {
        var currency = currencies.resolve(r.currency());
        Money.requireScale(r.baseSalary(), currency);
        if ((r.includedHours() == null) != (r.fixedOvertimePay() == null))
            throw ApiException.badRequest("error.fixedOvertimeIncomplete")
                    .withField(r.includedHours() == null ? "includedHours" : "fixedOvertimePay");
        if (r.fixedOvertimePay() != null) Money.requireScale(r.fixedOvertimePay(), currency);
        var managerial = Boolean.TRUE.equals(r.managerial());
        if (managerial && r.fixedOvertimePay() != null)
            throw ApiException.badRequest("error.managerialFixedOvertime").withField("fixedOvertimePay");
        var allowances = new ArrayList<SalaryAllowance>();
        for (int i = 0; i < r.allowances().size(); i++) {
            var a = r.allowances().get(i);
            requireScale(a.amount(), currency, "allowances[" + i + "].amount");
            allowances.add(new SalaryAllowance(a.name().strip(), a.amount(), a.taxable(), a.overtimeBase()));
        }
        var social = r.socialInsurance();
        if (social) {
            if (r.healthStandard() == null)
                throw ApiException.badRequest("validation.required").withField("healthStandard");
            if (r.pensionStandard() == null)
                throw ApiException.badRequest("validation.required").withField("pensionStandard");
            requireScale(r.healthStandard(), currency, "healthStandard");
            requireScale(r.pensionStandard(), currency, "pensionStandard");
        }
        var hours = r.includedHours() == null ? null : r.includedHours().setScale(2, RoundingMode.UNNECESSARY);
        return new EmployeeSalary.Values(
                YearMonth.parse(r.startMonth()).atDay(1),
                r.baseSalary(),
                currency,
                allowances,
                hours,
                r.fixedOvertimePay(),
                managerial,
                social,
                social ? r.healthStandard() : null,
                social ? r.pensionStandard() : null,
                r.employmentInsurance(),
                r.taxColumn(),
                r.dependents(),
                note(r.note()));
    }

    private static void requireScale(BigDecimal amount, Currency currency, String field) {
        try {
            Money.requireScale(amount, currency);
        } catch (ApiException e) {
            throw e.withField(field);
        }
    }

    private SalaryResponse find(UUID employeeId, LocalDate month) {
        var key = YearMonth.from(month).toString();
        return list(employeeId).stream()
                .filter(x -> x.startMonth().equals(key))
                .findFirst()
                .orElseThrow();
    }

    private EmployeeSalary salary(UUID employeeId, UUID id) {
        return repository
                .findById(id)
                .filter(x -> x.getEmployeeId().equals(employeeId))
                .orElseThrow(() -> ApiException.notFound("error.salaryNotFound"));
    }

    Employee employee(UUID id) {
        return employees.findById(id).orElseThrow(() -> ApiException.notFound("error.employeeNotFound"));
    }

    static void eligible(Employee e) {
        if (!e.getType().employed()) throw ApiException.badRequest("error.salaryNotEligible");
    }

    private YearMonth month(String value) {
        if (value == null || value.isBlank()) return YearMonth.from(LocalDate.now(clock.withZone(system.zone())));
        try {
            return YearMonth.parse(value);
        } catch (DateTimeParseException e) {
            throw ApiException.badRequest("error.badRequest");
        }
    }

    static String note(String note) {
        return note == null || note.isBlank() ? null : note.strip();
    }
}
