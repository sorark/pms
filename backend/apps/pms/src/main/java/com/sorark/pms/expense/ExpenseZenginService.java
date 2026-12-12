package com.sorark.pms.expense;

import com.sorark.pms.employee.Employee;
import com.sorark.pms.employee.EmployeeBankAccountRepository;
import com.sorark.pms.employee.EmployeeRepository;
import com.sorark.pms.payable.ZenginService;
import com.sorark.pms.payable.ZenginService.Transfer;
import com.sorark.pms.payable.ZenginService.ZenginFile;
import com.sorark.raku.core.error.ApiException;
import java.math.BigDecimal;
import java.util.Currency;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.TreeMap;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 経費精算の全銀データ：支払済みの経費（同じ支払日・円建て）を社員ごとに合計して 1 件の振込にする。振込先は社員の振込口座。
 */
@Service
@Transactional(readOnly = true)
public class ExpenseZenginService {

    private static final Currency JPY = Currency.getInstance("JPY");

    private final ExpenseService expenses;
    private final EmployeeRepository employees;
    private final EmployeeBankAccountRepository accounts;
    private final ZenginService zengin;

    public ExpenseZenginService(
            ExpenseService expenses,
            EmployeeRepository employees,
            EmployeeBankAccountRepository accounts,
            ZenginService zengin) {
        this.expenses = expenses;
        this.employees = employees;
        this.accounts = accounts;
        this.zengin = zengin;
    }

    public ZenginFile transferFile(List<UUID> ids) {
        if (ids == null || ids.isEmpty()) throw ApiException.badRequest("error.zenginEmpty");
        if (new HashSet<>(ids).size() > ZenginService.MAX) throw ApiException.badRequest("error.zenginTooMany");
        var claims = expenses.paidClaims(ids);
        var date = claims.getFirst().getPaidOn();
        for (var c : claims) {
            if (!c.getCurrency().equals(JPY)) throw ApiException.badRequest("error.zenginCurrency");
            if (!c.getPaidOn().equals(date)) throw ApiException.badRequest("error.zenginDateMixed");
        }
        var employeeMap =
                employees
                        .findAllById(
                                claims.stream().map(ExpenseClaim::getEmployeeId).collect(Collectors.toSet()))
                        .stream()
                        .collect(Collectors.toMap(Employee::getId, Function.identity()));
        // 社員ごとに合計（社員コード順）
        var totals = new TreeMap<String, BigDecimal>();
        var byCode = new HashMap<String, Employee>();
        for (var c : claims) {
            var e = employeeMap.get(c.getEmployeeId());
            byCode.put(e.getCode(), e);
            totals.merge(e.getCode(), c.getTotalAmount(), BigDecimal::add);
        }
        var transfers = totals.entrySet().stream()
                .map(entry -> {
                    var e = byCode.get(entry.getKey());
                    var a = accounts.findByEmployeeId(e.getId())
                            .orElseThrow(() -> new ApiException(
                                    HttpStatus.BAD_REQUEST, "error.zenginAccountMissing", e.getName()));
                    return new Transfer(
                            a.getBankCode(),
                            a.getBranchCode(),
                            a.getAccountType(),
                            a.getAccountNumber(),
                            a.getAccountHolder(),
                            entry.getValue(),
                            e.getName());
                })
                .toList();
        return zengin.write(date, transfers);
    }
}
