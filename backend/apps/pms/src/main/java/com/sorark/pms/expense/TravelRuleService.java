package com.sorark.pms.expense;

import com.sorark.pms.expense.TravelRuleDtos.TravelRuleRequest;
import com.sorark.pms.expense.TravelRuleDtos.TravelRuleResponse;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.core.error.OptimisticLock;
import com.sorark.raku.core.money.Currencies;
import com.sorark.raku.core.money.Money;
import com.sorark.raku.system.user.UserNames;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** 旅費規程（適用開始月で履歴）。参照はログインのみ、登録・修正・削除は expense:pay */
@Service
@Transactional(readOnly = true)
public class TravelRuleService {

    private final TravelRuleRepository repository;
    private final Currencies currencies;
    private final UserNames userNames;

    public TravelRuleService(TravelRuleRepository repository, Currencies currencies, UserNames userNames) {
        this.repository = repository;
        this.currencies = currencies;
        this.userNames = userNames;
    }

    public List<TravelRuleResponse> list() {
        var rules = repository.findAllByOrderByStartMonthDesc();
        var names = userNames.of(rules);
        var currency = currencies.defaultCurrency();
        var result = new ArrayList<TravelRuleResponse>();
        YearMonth next = null;
        for (var r : rules) {
            result.add(TravelRuleResponse.from(r, next == null ? null : next.minusMonths(1), currency, names));
            next = YearMonth.from(r.getStartMonth());
        }
        return result;
    }

    /** 日付に適用される規程（なければ空） */
    Optional<TravelRule> ruleOn(List<TravelRule> rulesDesc, LocalDate date) {
        return rulesDesc.stream().filter(r -> !r.getStartMonth().isAfter(date)).findFirst();
    }

    /** 適用開始月の新しい順（明細ごとの規程を探すため、まとめて読む） */
    List<TravelRule> rulesDesc() {
        return repository.findAllByOrderByStartMonthDesc();
    }

    @Transactional
    public TravelRuleResponse create(TravelRuleRequest r) {
        var values = values(r);
        if (repository.existsByStartMonth(values.startMonth()))
            throw ApiException.conflict("error.travelRuleExists").withField("startMonth");
        var rule = repository.save(new TravelRule(values));
        repository.flush();
        return find(rule.getId());
    }

    @Transactional
    public TravelRuleResponse update(UUID id, TravelRuleRequest r) {
        var rule = rule(id);
        OptimisticLock.check(r.version(), rule.getVersion());
        var values = values(r);
        if (repository.existsByStartMonthAndIdNot(values.startMonth(), id))
            throw ApiException.conflict("error.travelRuleExists").withField("startMonth");
        rule.update(values);
        repository.flush();
        return find(id);
    }

    @Transactional
    public void delete(UUID id, long version) {
        var rule = rule(id);
        OptimisticLock.check(version, rule.getVersion());
        repository.delete(rule);
    }

    private TravelRuleResponse find(UUID id) {
        return list().stream().filter(x -> x.id().equals(id)).findFirst().orElseThrow();
    }

    private TravelRule rule(UUID id) {
        return repository.findById(id).orElseThrow(() -> ApiException.notFound("error.travelRuleNotFound"));
    }

    private TravelRule.Values values(TravelRuleRequest r) {
        var currency = currencies.defaultCurrency();
        return new TravelRule.Values(
                YearMonth.parse(r.startMonth()).atDay(1),
                amount(r.perDiemDay(), currency, "perDiemDay"),
                amount(r.perDiemStay(), currency, "perDiemStay"),
                amount(r.lodgingLimit(), currency, "lodgingLimit"),
                r.note() == null || r.note().isBlank() ? null : r.note().strip());
    }

    private static BigDecimal amount(BigDecimal v, java.util.Currency currency, String field) {
        if (v == null) return null;
        try {
            Money.requireScale(v, currency);
        } catch (ApiException e) {
            throw e.withField(field);
        }
        return v;
    }
}
