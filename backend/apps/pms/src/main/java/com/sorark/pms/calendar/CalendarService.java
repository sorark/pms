package com.sorark.pms.calendar;

import com.sorark.pms.calendar.CalendarDtos.HolidayRequest;
import com.sorark.pms.calendar.CalendarDtos.HolidayResponse;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.core.error.OptimisticLock;
import com.sorark.raku.system.user.UserNames;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.Year;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** 会社カレンダー：土日と登録した休日が休日。作業時間（休日出勤・休暇の検査）が参照する。 */
@Service
@Transactional(readOnly = true)
public class CalendarService {

    private final CompanyHolidayRepository repository;
    private final UserNames userNames;

    public CalendarService(CompanyHolidayRepository repository, UserNames userNames) {
        this.repository = repository;
        this.userNames = userNames;
    }

    /** その年の登録済みの休日（日付順） */
    public List<HolidayResponse> list(int year) {
        if (year < 1900 || year > 2200)
            throw ApiException.badRequest("error.badRequest").withField("year");
        var y = Year.of(year);
        var holidays = repository.findByDateBetweenOrderByDate(y.atDay(1), y.atDay(y.length()));
        var names = userNames.of(holidays);
        return holidays.stream().map(h -> HolidayResponse.from(h, names)).toList();
    }

    /** 期間内の登録済みの休日（日付 → 名称）。土日は含まない */
    public Map<LocalDate, String> holidays(LocalDate from, LocalDate to) {
        var map = new TreeMap<LocalDate, String>();
        for (var h : repository.findByDateBetweenOrderByDate(from, to)) map.put(h.getDate(), h.getName());
        return map;
    }

    public static boolean isWeekend(LocalDate date) {
        return date.getDayOfWeek() == DayOfWeek.SATURDAY || date.getDayOfWeek() == DayOfWeek.SUNDAY;
    }

    @Transactional
    public HolidayResponse create(HolidayRequest r) {
        if (repository.existsByDate(r.date()))
            throw ApiException.conflict("error.holidayExists").withField("date");
        var h = repository.save(new CompanyHoliday(r.date(), r.name().strip()));
        repository.flush();
        return HolidayResponse.from(h, userNames.of(h));
    }

    @Transactional
    public HolidayResponse update(UUID id, HolidayRequest r) {
        var h = find(id);
        OptimisticLock.check(r.version(), h.getVersion());
        if (repository.existsByDateAndIdNot(r.date(), id))
            throw ApiException.conflict("error.holidayExists").withField("date");
        h.update(r.date(), r.name().strip());
        repository.flush();
        return HolidayResponse.from(h, userNames.of(h));
    }

    @Transactional
    public void delete(UUID id, long version) {
        var h = find(id);
        OptimisticLock.check(version, h.getVersion());
        repository.delete(h);
    }

    private CompanyHoliday find(UUID id) {
        return repository.findById(id).orElseThrow(() -> ApiException.notFound("error.holidayNotFound"));
    }
}
