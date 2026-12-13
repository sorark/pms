package com.sorark.pms.calendar;

import com.sorark.raku.system.job.JobContext;
import com.sorark.raku.system.job.JobHandler;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Component;

/**
 * 祝日の取り込み（raku.system.job.schedules で毎年起動）：内閣府の CSV から今年以降の祝日と年末年始を登録する。
 * 内閣府は毎年 2 月ごろ翌年の祝日（春分・秋分は官報の公表後）を追加する
 */
@Component
class HolidayImportJob implements JobHandler<Void> {

    static final String TYPE = "holiday.import";

    private final HolidayImportService service;

    HolidayImportJob(@Lazy HolidayImportService service) {
        this.service = service;
    }

    @Override
    public String type() {
        return TYPE;
    }

    @Override
    public Class<Void> paramsType() {
        return Void.class;
    }

    @Override
    public int maxAttempts() {
        return 3;
    }

    @Override
    public void run(Void params, JobContext ctx) {
        var result = service.importFromSource(true);
        ctx.message("job.holidayImport.done", result.added(), result.lastDate().toString());
    }
}
