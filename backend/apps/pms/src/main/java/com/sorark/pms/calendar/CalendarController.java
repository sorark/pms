package com.sorark.pms.calendar;

import com.sorark.pms.calendar.CalendarDtos.HolidayImportRequest;
import com.sorark.pms.calendar.CalendarDtos.HolidayImportResult;
import com.sorark.pms.calendar.CalendarDtos.HolidayRequest;
import com.sorark.pms.calendar.CalendarDtos.HolidayResponse;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.system.audit.AuditLog;
import jakarta.validation.Valid;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/holidays")
public class CalendarController {

    private final CalendarService service;
    private final HolidayImportService importer;

    public CalendarController(CalendarService service, HolidayImportService importer) {
        this.service = service;
        this.importer = importer;
    }

    /** その年の会社の休日（登录即可：作業時間の入力でも使う） */
    @GetMapping
    public List<HolidayResponse> list(@RequestParam int year) {
        return service.list(year);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('calendar:edit')")
    @AuditLog(value = "holiday.create", target = "holiday")
    public HolidayResponse create(@Valid @RequestBody HolidayRequest request) {
        return service.create(request);
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('calendar:edit')")
    @AuditLog(value = "holiday.update", target = "holiday")
    public HolidayResponse update(@PathVariable UUID id, @Valid @RequestBody HolidayRequest request) {
        return service.update(id, request);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('calendar:edit')")
    @AuditLog(value = "holiday.delete", target = "holiday")
    public void delete(@PathVariable UUID id, @RequestParam long version) {
        service.delete(id, version);
    }

    /** 内閣府の祝日 CSV をダウンロードして、今年以降の祝日（と年末年始）を登録する */
    @PostMapping("/import")
    @PreAuthorize("hasAuthority('calendar:edit')")
    @AuditLog(value = "holiday.import", target = "holiday")
    public HolidayImportResult importHolidays(@RequestBody HolidayImportRequest request) {
        return importer.importFromSource(request.yearEnd());
    }

    /** サーバーから内閣府に接続できないとき：ダウンロードした CSV（同じ形式）をアップロードして取り込む */
    @PostMapping(value = "/import/file", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAuthority('calendar:edit')")
    @AuditLog(value = "holiday.import", target = "holiday")
    public HolidayImportResult importFile(
            @RequestParam MultipartFile file, @RequestParam(defaultValue = "true") boolean yearEnd) {
        if (file.getSize() > HolidayImportService.MAX_BYTES)
            throw ApiException.badRequest("error.holidayCsvTooLarge").withField("file");
        try {
            return importer.importCsv(file.getBytes(), yearEnd);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
