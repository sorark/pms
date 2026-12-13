package com.sorark.pms.costrate;

import com.sorark.pms.costrate.CostRateDtos.CostRateRequest;
import com.sorark.pms.costrate.CostRateDtos.CostRateResponse;
import com.sorark.pms.employee.Employee;
import com.sorark.pms.employee.EmployeeRepository;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.core.error.OptimisticLock;
import com.sorark.raku.core.money.Currencies;
import com.sorark.raku.core.money.Money;
import com.sorark.raku.system.user.UserNames;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 社員の原価単価（時間単価）の履歴。プロジェクトの労務費 = 承認済みの作業時間 × その月に適用される単価。
 * 正社員・契約社員だけ登録できる（BP・個人事業主の原価は発注・仕入で計上する）
 */
@Service
@Transactional(readOnly = true)
public class CostRateService {

    private final EmployeeCostRateRepository repository;
    private final EmployeeRepository employees;
    private final Currencies currencies;
    private final UserNames userNames;

    public CostRateService(
            EmployeeCostRateRepository repository,
            EmployeeRepository employees,
            Currencies currencies,
            UserNames userNames) {
        this.repository = repository;
        this.employees = employees;
        this.currencies = currencies;
        this.userNames = userNames;
    }

    /** 社員の単価履歴（新しい適用開始月から）。各行に適用終了月（次の単価の前月）を付ける */
    public List<CostRateResponse> list(UUID employeeId) {
        employee(employeeId);
        var rates = repository.findByEmployeeIdOrderByStartMonthDesc(employeeId);
        var names = userNames.of(rates);
        var result = new ArrayList<CostRateResponse>();
        YearMonth next = null;
        for (var r : rates) {
            result.add(CostRateResponse.from(r, next == null ? null : next.minusMonths(1), names));
            next = YearMonth.from(r.getStartMonth());
        }
        return result;
    }

    @Transactional
    public CostRateResponse create(UUID employeeId, CostRateRequest r) {
        eligible(employee(employeeId));
        var month = month(r.startMonth());
        if (repository.existsByEmployeeIdAndStartMonth(employeeId, month))
            throw ApiException.conflict("error.costRateExists").withField("startMonth");
        var currency = currencies.resolve(r.currency());
        Money.requireScale(r.hourlyRate(), currency);
        repository.save(new EmployeeCostRate(employeeId, month, r.hourlyRate(), currency, note(r.note())));
        repository.flush();
        return find(employeeId, month);
    }

    @Transactional
    public CostRateResponse update(UUID employeeId, UUID id, CostRateRequest r) {
        var rate = rate(employeeId, id);
        OptimisticLock.check(r.version(), rate.getVersion());
        var month = month(r.startMonth());
        if (repository.existsByEmployeeIdAndStartMonthAndIdNot(employeeId, month, id))
            throw ApiException.conflict("error.costRateExists").withField("startMonth");
        var currency = currencies.resolve(r.currency());
        Money.requireScale(r.hourlyRate(), currency);
        rate.update(month, r.hourlyRate(), currency, note(r.note()));
        repository.flush();
        return find(employeeId, month);
    }

    @Transactional
    public void delete(UUID employeeId, UUID id, long version) {
        var rate = rate(employeeId, id);
        OptimisticLock.check(version, rate.getVersion());
        repository.delete(rate);
    }

    private CostRateResponse find(UUID employeeId, LocalDate month) {
        var key = YearMonth.from(month).toString();
        return list(employeeId).stream()
                .filter(x -> x.startMonth().equals(key))
                .findFirst()
                .orElseThrow();
    }

    private EmployeeCostRate rate(UUID employeeId, UUID id) {
        return repository
                .findById(id)
                .filter(x -> x.getEmployeeId().equals(employeeId))
                .orElseThrow(() -> ApiException.notFound("error.costRateNotFound"));
    }

    private Employee employee(UUID id) {
        return employees.findById(id).orElseThrow(() -> ApiException.notFound("error.employeeNotFound"));
    }

    private static void eligible(Employee e) {
        if (!e.getType().employed()) throw ApiException.badRequest("error.costRateNotEligible");
    }

    private static LocalDate month(String value) {
        return YearMonth.parse(value).atDay(1);
    }

    private static String note(String note) {
        return note == null || note.isBlank() ? null : note.strip();
    }
}
