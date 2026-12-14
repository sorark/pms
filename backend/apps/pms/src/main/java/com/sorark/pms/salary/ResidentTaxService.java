package com.sorark.pms.salary;

import com.sorark.pms.salary.SalaryDtos.ResidentTaxRequest;
import com.sorark.pms.salary.SalaryDtos.ResidentTaxResponse;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.core.error.OptimisticLock;
import com.sorark.raku.core.money.Currencies;
import com.sorark.raku.core.money.Money;
import com.sorark.raku.system.user.UserNames;
import java.math.BigDecimal;
import java.util.Currency;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** 住民税（特別徴収税額通知書の年度ごとの税額）。正社員・契約社員だけ */
@Service
@Transactional(readOnly = true)
public class ResidentTaxService {

    private final ResidentTaxRepository repository;
    private final SalaryService salaries;
    private final Currencies currencies;
    private final UserNames userNames;

    public ResidentTaxService(
            ResidentTaxRepository repository, SalaryService salaries, Currencies currencies, UserNames userNames) {
        this.repository = repository;
        this.salaries = salaries;
        this.currencies = currencies;
        this.userNames = userNames;
    }

    public List<ResidentTaxResponse> list(UUID employeeId) {
        salaries.employee(employeeId);
        var taxes = repository.findByEmployeeIdOrderByFiscalYearDesc(employeeId);
        var names = userNames.of(taxes);
        return taxes.stream().map(t -> ResidentTaxResponse.from(t, names)).toList();
    }

    @Transactional
    public ResidentTaxResponse create(UUID employeeId, ResidentTaxRequest r) {
        SalaryService.eligible(salaries.employee(employeeId));
        if (repository.existsByEmployeeIdAndFiscalYear(employeeId, r.fiscalYear()))
            throw ApiException.conflict("error.residentTaxExists").withField("fiscalYear");
        var currency = currency(r);
        var tax = repository.save(new ResidentTax(
                employeeId, r.fiscalYear(), r.juneAmount(), r.monthlyAmount(), currency, SalaryService.note(r.note())));
        repository.flush();
        return ResidentTaxResponse.from(tax, userNames.of(tax));
    }

    @Transactional
    public ResidentTaxResponse update(UUID employeeId, UUID id, ResidentTaxRequest r) {
        var tax = tax(employeeId, id);
        OptimisticLock.check(r.version(), tax.getVersion());
        if (repository.existsByEmployeeIdAndFiscalYearAndIdNot(employeeId, r.fiscalYear(), id))
            throw ApiException.conflict("error.residentTaxExists").withField("fiscalYear");
        tax.update(r.fiscalYear(), r.juneAmount(), r.monthlyAmount(), currency(r), SalaryService.note(r.note()));
        repository.flush();
        return ResidentTaxResponse.from(tax, userNames.of(tax));
    }

    @Transactional
    public void delete(UUID employeeId, UUID id, long version) {
        var tax = tax(employeeId, id);
        OptimisticLock.check(version, tax.getVersion());
        repository.delete(tax);
    }

    private Currency currency(ResidentTaxRequest r) {
        var currency = currencies.resolve(r.currency());
        requireScale(r.juneAmount(), currency, "juneAmount");
        requireScale(r.monthlyAmount(), currency, "monthlyAmount");
        return currency;
    }

    private static void requireScale(BigDecimal amount, Currency currency, String field) {
        try {
            Money.requireScale(amount, currency);
        } catch (ApiException e) {
            throw e.withField(field);
        }
    }

    private ResidentTax tax(UUID employeeId, UUID id) {
        return repository
                .findById(id)
                .filter(x -> x.getEmployeeId().equals(employeeId))
                .orElseThrow(() -> ApiException.notFound("error.residentTaxNotFound"));
    }
}
