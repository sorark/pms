package com.sorark.pms.calendar;

import com.sorark.pms.calendar.CalendarDtos.HolidayImportResult;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.system.RakuSystemProperties;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.Charset;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.LocalDate;
import java.time.MonthDay;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.HashSet;
import java.util.List;
import java.util.TreeMap;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 祝日の取り込み：内閣府の CSV（または同じ形式のファイル）から今年以降の祝日を登録する。
 * 登録済みの日付と、削除した日付（会社として休日にしないと決めたもの）は登録しない。年末年始（12/29〜1/3）も追加できる。
 */
@Service
public class HolidayImportService {

    /** 年末年始休暇（1/1 は元日として CSV にある） */
    static final List<MonthDay> YEAR_END = List.of(
            MonthDay.of(12, 29), MonthDay.of(12, 30), MonthDay.of(12, 31), MonthDay.of(1, 2), MonthDay.of(1, 3));

    static final String YEAR_END_NAME = "年末年始休暇";
    static final int MAX_BYTES = 1024 * 1024;
    private static final int MAX_NAME = 50;
    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("uuuu/M/d");
    private static final Charset SHIFT_JIS = Charset.forName("MS932");

    private final CompanyHolidayRepository repository;
    private final HolidaySource source;
    private final JdbcClient jdbc;
    private final RakuSystemProperties system;
    private final Clock clock;

    public HolidayImportService(
            CompanyHolidayRepository repository,
            HolidaySource source,
            JdbcClient jdbc,
            RakuSystemProperties system,
            Clock clock) {
        this.repository = repository;
        this.source = source;
        this.jdbc = jdbc;
        this.system = system;
        this.clock = clock;
    }

    /** 内閣府の CSV をダウンロードして取り込む */
    @Transactional
    public HolidayImportResult importFromSource(boolean yearEnd) {
        return importCsv(source.fetch(), yearEnd);
    }

    /** CSV（日付 yyyy/M/d, 名称。Shift_JIS または UTF-8）を取り込む */
    @Transactional
    public HolidayImportResult importCsv(byte[] csv, boolean yearEnd) {
        if (csv.length > MAX_BYTES) throw ApiException.badRequest("error.holidayCsvTooLarge");
        var parsed = parse(decode(csv));
        if (parsed.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "error.holidayCsvInvalid", 1);
        var from = LocalDate.now(clock.withZone(system.zone())).withDayOfYear(1);
        var last = parsed.lastKey();
        var candidates = new TreeMap<LocalDate, String>(parsed.tailMap(from));
        if (yearEnd)
            for (int y = from.getYear(); y <= last.getYear(); y++)
                for (var md : YEAR_END) candidates.putIfAbsent(md.atYear(y), YEAR_END_NAME);
        // 登録済み・削除済みの日付（削除済みは会社として休日にしないと決めたもの）
        var known = new HashSet<>(jdbc.sql("select holiday_date from company_holiday where holiday_date >= :from")
                .param("from", from)
                .query(LocalDate.class)
                .list());
        var added = 0;
        for (var e : candidates.entrySet()) {
            if (known.contains(e.getKey())) continue;
            repository.save(new CompanyHoliday(e.getKey(), e.getValue()));
            added++;
        }
        repository.flush();
        return new HolidayImportResult(added, candidates.size() - added, last);
    }

    /** UTF-8（BOM 可）として読めなければ Shift_JIS（内閣府の CSV） */
    static String decode(byte[] bytes) {
        try {
            var text = StandardCharsets.UTF_8
                    .newDecoder()
                    .onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT)
                    .decode(ByteBuffer.wrap(bytes))
                    .toString();
            return text.startsWith("﻿") ? text.substring(1) : text;
        } catch (CharacterCodingException e) {
            return new String(bytes, SHIFT_JIS);
        }
    }

    /** 1 行 1 日：日付（yyyy/M/d）, 名称。1 行目の見出しは読み飛ばす。形式が違う行は行番号付きで 400 */
    static TreeMap<LocalDate, String> parse(String text) {
        var result = new TreeMap<LocalDate, String>();
        var lines = text.split("\\R");
        for (int i = 0; i < lines.length; i++) {
            var line = lines[i].strip();
            if (line.isEmpty()) continue;
            var cols = line.split(",", -1);
            var date = unquote(cols[0]);
            LocalDate d;
            try {
                d = LocalDate.parse(date.replace('-', '/'), DATE);
            } catch (DateTimeParseException e) {
                if (result.isEmpty() && i == 0) continue; // 見出し
                throw invalid(i + 1);
            }
            var name = cols.length > 1 ? unquote(cols[1]) : "";
            if (name.isEmpty() || name.length() > MAX_NAME) throw invalid(i + 1);
            result.put(d, name);
        }
        return result;
    }

    private static String unquote(String s) {
        var v = s.strip();
        if (v.length() >= 2 && v.startsWith("\"") && v.endsWith("\"")) v = v.substring(1, v.length() - 1);
        return v.strip();
    }

    private static ApiException invalid(int line) {
        return new ApiException(HttpStatus.BAD_REQUEST, "error.holidayCsvInvalid", line);
    }
}
