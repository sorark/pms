package com.sorark.pms.payroll;

import com.sorark.pms.employee.Employee;
import com.sorark.pms.employee.EmployeeRepository;
import com.sorark.pms.payroll.PriorPaymentDtos.PriorPaymentList;
import com.sorark.pms.payroll.PriorPaymentDtos.PriorPaymentRequest;
import com.sorark.pms.payroll.PriorPaymentDtos.PriorPaymentResponse;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.core.error.OptimisticLock;
import com.sorark.raku.core.money.Currencies;
import com.sorark.raku.core.money.Money;
import com.sorark.raku.system.user.UserNames;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Currency;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 導入前の給与支払実績（社員・支給日ごと）。正社員・契約社員だけ。システムで給与計算した月と同じ支給月は登録できない（二重に数えないため）。
 */
@Service
@Transactional(readOnly = true)
public class PriorPaymentService {

    /** 年の合計（年末調整・源泉徴収票に加える） */
    public record Totals(BigDecimal taxable, BigDecimal socialInsurance, BigDecimal incomeTax) {
        static final Totals ZERO = new Totals(BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO);
    }

    private final PriorPaymentRepository repository;
    private final EmployeeRepository employees;
    private final Currencies currencies;
    private final UserNames userNames;
    private final JdbcClient jdbc;

    public PriorPaymentService(
            PriorPaymentRepository repository,
            EmployeeRepository employees,
            Currencies currencies,
            UserNames userNames,
            JdbcClient jdbc) {
        this.repository = repository;
        this.employees = employees;
        this.currencies = currencies;
        this.userNames = userNames;
        this.jdbc = jdbc;
    }

    public PriorPaymentList list(UUID employeeId, int year) {
        employee(employeeId);
        var rows = payments(employeeId, year);
        var names = userNames.of(rows);
        var currency =
                rows.isEmpty() ? currencies.resolve(null) : rows.getFirst().getCurrency();
        var totals = totals(rows);
        return new PriorPaymentList(
                rows.stream().map(p -> PriorPaymentResponse.from(p, names)).toList(),
                Money.scaled(totals.taxable(), currency),
                Money.scaled(totals.socialInsurance(), currency),
                Money.scaled(totals.incomeTax(), currency),
                currency);
    }

    /** その年（支給日）の合計 */
    public Totals totals(UUID employeeId, int year) {
        return totals(payments(employeeId, year));
    }

    /** その年の実績が since より後に登録・修正・削除されたか（年末調整の計算をやり直す必要がある） */
    public boolean changedSince(UUID employeeId, int year, Instant since) {
        var latest = jdbc.sql("""
                        select max(greatest(updated_at, coalesce(deleted_at, updated_at))) from payroll_prior_payment
                        where employee_id = :e and extract(year from pay_date) = :y""")
                .param("e", employeeId)
                .param("y", year)
                .query(java.sql.Timestamp.class)
                .optional()
                .orElse(null);
        return latest != null && latest.toInstant().isAfter(since);
    }

    @Transactional
    public PriorPaymentResponse create(UUID employeeId, PriorPaymentRequest r) {
        eligible(employee(employeeId));
        var values = values(employeeId, r, null);
        var payment = repository.save(new PriorPayment(employeeId, values));
        repository.flush();
        return PriorPaymentResponse.from(payment, userNames.of(payment));
    }

    @Transactional
    public PriorPaymentResponse update(UUID employeeId, UUID id, PriorPaymentRequest r) {
        var payment = payment(employeeId, id);
        OptimisticLock.check(r.version(), payment.getVersion());
        payment.update(values(employeeId, r, id));
        repository.flush();
        return PriorPaymentResponse.from(payment, userNames.of(payment));
    }

    @Transactional
    public void delete(UUID employeeId, UUID id, long version) {
        var payment = payment(employeeId, id);
        OptimisticLock.check(version, payment.getVersion());
        repository.delete(payment);
    }

    private java.util.List<PriorPayment> payments(UUID employeeId, int year) {
        return repository.findByEmployeeIdAndPayDateBetweenOrderByPayDate(
                employeeId, LocalDate.of(year, 1, 1), LocalDate.of(year, 12, 31));
    }

    private static Totals totals(java.util.List<PriorPayment> rows) {
        var t = Totals.ZERO;
        for (var p : rows)
            t = new Totals(
                    t.taxable().add(p.getTaxable()),
                    t.socialInsurance().add(p.getSocialInsurance()),
                    t.incomeTax().add(p.getIncomeTax()));
        return t;
    }

    private PriorPayment.Values values(UUID employeeId, PriorPaymentRequest r, UUID self) {
        Currency currency = currencies.resolve(r.currency());
        requireScale(r.taxable(), currency, "taxable");
        requireScale(r.socialInsurance(), currency, "socialInsurance");
        requireScale(r.incomeTax(), currency, "incomeTax");
        var exists = self == null
                ? repository.existsByEmployeeIdAndPayDate(employeeId, r.payDate())
                : repository.existsByEmployeeIdAndPayDateAndIdNot(employeeId, r.payDate(), self);
        if (exists) throw ApiException.conflict("error.priorPaymentExists").withField("payDate");
        // システムで給与計算した支給月と重ならない（同じ給与を二重に数えない）
        var overlap = jdbc.sql("""
                        select count(*) from payslip s join payroll_run r on r.id = s.run_id
                        where s.employee_id = :e and s.deleted_at is null and r.deleted_at is null
                          and date_trunc('month', r.pay_date) = date_trunc('month', cast(:d as date))""")
                        .param("e", employeeId)
                        .param("d", r.payDate())
                        .query(Long.class)
                        .single()
                > 0;
        if (overlap) throw ApiException.badRequest("error.priorPaymentOverlap").withField("payDate");
        var note = r.note() == null || r.note().isBlank() ? null : r.note().strip();
        return new PriorPayment.Values(r.payDate(), r.taxable(), r.socialInsurance(), r.incomeTax(), currency, note);
    }

    private static void requireScale(BigDecimal amount, Currency currency, String field) {
        try {
            Money.requireScale(amount, currency);
        } catch (ApiException e) {
            throw e.withField(field);
        }
    }

    private PriorPayment payment(UUID employeeId, UUID id) {
        return repository
                .findById(id)
                .filter(p -> p.getEmployeeId().equals(employeeId))
                .orElseThrow(() -> ApiException.notFound("error.priorPaymentNotFound"));
    }

    private Employee employee(UUID id) {
        return employees.findById(id).orElseThrow(() -> ApiException.notFound("error.employeeNotFound"));
    }

    private static void eligible(Employee e) {
        if (!e.getType().employed()) throw ApiException.badRequest("error.salaryNotEligible");
    }
}
