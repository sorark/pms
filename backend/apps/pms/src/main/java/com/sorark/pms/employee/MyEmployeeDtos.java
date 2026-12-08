package com.sorark.pms.employee;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/** マイページ：本人の社員情報。備考などの社内管理用の項目は返さない。 */
public final class MyEmployeeDtos {

    private MyEmployeeDtos() {}

    /**
     * 本人の社員情報。
     *
     * @param deptName 部署名（部署未設定・削除済みは空）
     * @param positionName 役職名
     */
    public record MyEmployeeResponse(
            UUID id,
            String code,
            EmployeeType type,
            String name,
            String nameKana,
            @Schema(nullable = true) String nameRomaji,
            @Schema(nullable = true) Gender gender,
            @Schema(nullable = true) LocalDate birthDate,
            @Schema(nullable = true) String deptName,
            @Schema(nullable = true) String positionName,
            /** 所属会社（取引先）のコードと名称 */
            @Schema(nullable = true) String partnerCode,
            @Schema(nullable = true) String partnerName,
            LocalDate hireDate,
            @Schema(nullable = true) LocalDate retireDate,
            EmployeeStatus status,
            @Schema(nullable = true) String email,
            @Schema(nullable = true) String phone,
            @Schema(nullable = true) String postalCode,
            @Schema(nullable = true) String address,
            @Schema(nullable = true) String nearestStation,
            long version,
            Instant updatedAt) {}

    /**
     * 本人による連絡先の変更（承認不要、人事担当に通知）。規則は社員の編集と同じ。
     *
     * @param version 読み取り時のバージョン（楽観ロック）
     */
    public record MyContactRequest(
            @Schema(nullable = true)
            @Size(max = 20, message = "{validation.size}")
            @Pattern(regexp = "[0-9+() -]*", message = "{validation.phone}")
            String phone,

            /** 123-4567 または 1234567（123-4567 で保存） */
            @Schema(nullable = true) @Pattern(regexp = "(\\d{3}-?\\d{4})?", message = "{validation.postalCode}")
            String postalCode,

            @Schema(nullable = true) @Size(max = 200, message = "{validation.size}")
            String address,

            @Schema(nullable = true) @Size(max = 50, message = "{validation.size}")
            String nearestStation,

            @NotNull Long version) {

        MyContactRequest normalized() {
            var zip = blankToNull(postalCode);
            if (zip != null && !zip.contains("-")) zip = zip.substring(0, 3) + "-" + zip.substring(3);
            return new MyContactRequest(
                    blankToNull(phone), zip, blankToNull(address), blankToNull(nearestStation), version);
        }

        private static String blankToNull(String s) {
            return s == null || s.isBlank() ? null : s.trim();
        }
    }
}
