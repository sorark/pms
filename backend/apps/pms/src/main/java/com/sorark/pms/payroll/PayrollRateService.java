package com.sorark.pms.payroll;

import com.sorark.pms.payroll.PayrollDtos.PayrollRateRequest;
import com.sorark.pms.payroll.PayrollDtos.PayrollRateResponse;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.core.error.OptimisticLock;
import com.sorark.raku.system.user.UserNames;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** 給与計算の料率・基準（適用開始月で履歴） */
@Service
@Transactional(readOnly = true)
public class PayrollRateService {

    private final PayrollRateRepository repository;
    private final UserNames userNames;

    public PayrollRateService(PayrollRateRepository repository, UserNames userNames) {
        this.repository = repository;
        this.userNames = userNames;
    }

    public List<PayrollRateResponse> list() {
        var rates = repository.findAllByOrderByStartMonthDesc();
        var names = userNames.of(rates);
        var result = new ArrayList<PayrollRateResponse>();
        YearMonth next = null;
        for (var r : rates) {
            result.add(PayrollRateResponse.from(r, next == null ? null : next.minusMonths(1), names));
            next = YearMonth.from(r.getStartMonth());
        }
        return result;
    }

    @Transactional
    public PayrollRateResponse create(PayrollRateRequest r) {
        var values = values(r);
        if (repository.existsByStartMonth(values.startMonth()))
            throw ApiException.conflict("error.payrollRateExists").withField("startMonth");
        var rate = repository.save(new PayrollRate(values));
        repository.flush();
        return find(rate.getId());
    }

    @Transactional
    public PayrollRateResponse update(UUID id, PayrollRateRequest r) {
        var rate = rate(id);
        OptimisticLock.check(r.version(), rate.getVersion());
        var values = values(r);
        if (repository.existsByStartMonthAndIdNot(values.startMonth(), id))
            throw ApiException.conflict("error.payrollRateExists").withField("startMonth");
        rate.update(values);
        repository.flush();
        return find(id);
    }

    @Transactional
    public void delete(UUID id, long version) {
        var rate = rate(id);
        OptimisticLock.check(version, rate.getVersion());
        repository.delete(rate);
    }

    private PayrollRateResponse find(UUID id) {
        return list().stream().filter(x -> x.id().equals(id)).findFirst().orElseThrow();
    }

    private PayrollRate rate(UUID id) {
        return repository.findById(id).orElseThrow(() -> ApiException.notFound("error.payrollRateNotFound"));
    }

    private static PayrollRate.Values values(PayrollRateRequest r) {
        return new PayrollRate.Values(
                YearMonth.parse(r.startMonth()).atDay(1),
                r.healthRate(),
                r.careRate(),
                r.pensionRate(),
                r.childRate(),
                r.employmentRate(),
                r.monthlyHours(),
                r.overtimePremium(),
                r.holidayPremium(),
                r.note() == null || r.note().isBlank() ? null : r.note().strip());
    }
}
