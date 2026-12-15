package com.sorark.pms.expense;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface TravelRuleRepository extends JpaRepository<TravelRule, UUID> {

    List<TravelRule> findAllByOrderByStartMonthDesc();

    boolean existsByStartMonth(LocalDate startMonth);

    boolean existsByStartMonthAndIdNot(LocalDate startMonth, UUID id);
}
