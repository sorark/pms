package com.sorark.pms.calendar;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface CompanyHolidayRepository extends JpaRepository<CompanyHoliday, UUID> {

    List<CompanyHoliday> findByDateBetweenOrderByDate(LocalDate from, LocalDate to);

    boolean existsByDate(LocalDate date);

    boolean existsByDateAndIdNot(LocalDate date, UUID id);
}
