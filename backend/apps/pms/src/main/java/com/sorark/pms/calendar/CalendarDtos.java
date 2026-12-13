package com.sorark.pms.calendar;

import com.sorark.raku.system.user.UserNames;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/** 会社カレンダーの請求 / 応答（前端 types/calendar.ts）。 */
public final class CalendarDtos {

    private CalendarDtos() {}

    public record HolidayResponse(
            UUID id,
            LocalDate date,
            String name,
            long version,
            Instant updatedAt,
            @Schema(nullable = true) String updatedByName) {

        static HolidayResponse from(CompanyHoliday h, UserNames.Lookup names) {
            return new HolidayResponse(
                    h.getId(),
                    h.getDate(),
                    h.getName(),
                    h.getVersion(),
                    h.getUpdatedAt(),
                    names.name(h.getUpdatedBy()));
        }
    }

    public record HolidayRequest(
            @NotNull(message = "{validation.required}") LocalDate date,

            @NotBlank(message = "{validation.required}") @Size(max = 50, message = "{validation.size}")
            String name,

            /** 编辑时必填：读取时的版本号（乐观锁）；新建时为空 */
            @Schema(nullable = true) Long version) {}

    /** 祝日の取り込み：年末年始（12/29〜1/3）も登録するか */
    public record HolidayImportRequest(boolean yearEnd) {}

    /** 取り込みの結果：登録した日数、登録済み・削除済みで登録しなかった日数、CSV の最後の日付 */
    public record HolidayImportResult(int added, int skipped, LocalDate lastDate) {}
}
