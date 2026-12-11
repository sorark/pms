package com.sorark.pms.employee;

import com.sorark.pms.partner.Partner;
import com.sorark.raku.system.user.UserNames;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Set;
import java.util.UUID;

/** 社員接口的请求 / 响应，字段与前端 types/employee.ts 对齐。 */
public final class EmployeeDtos {

    private EmployeeDtos() {}

    public record EmployeeResponse(
            UUID id,
            String code,
            EmployeeType type,
            String name,
            String nameKana,
            @Schema(nullable = true) String nameRomaji,
            @Schema(nullable = true) Gender gender,
            @Schema(nullable = true) LocalDate birthDate,
            @Schema(nullable = true) UUID deptId,
            @Schema(nullable = true) UUID positionId,
            /** 所属会社（取引先） */
            @Schema(nullable = true) UUID partnerId,
            /** 所属会社のコードと名称 */
            @Schema(nullable = true) String partnerCode,
            @Schema(nullable = true) String partnerName,
            LocalDate hireDate,
            @Schema(nullable = true) LocalDate retireDate,
            /** 在籍状态（按业务时区的今天计算） */
            EmployeeStatus status,
            @Schema(nullable = true) String email,
            @Schema(nullable = true) String phone,
            @Schema(nullable = true) String postalCode,
            @Schema(nullable = true) String address,
            @Schema(nullable = true) String nearestStation,
            @Schema(nullable = true) UUID userId,
            /** 登录账号的用户名（未关联或账号已删除时为空） */
            @Schema(nullable = true) String username,
            @Schema(nullable = true) String note,
            long version,
            Instant createdAt,
            @Schema(nullable = true) String createdByName,
            Instant updatedAt,
            @Schema(nullable = true) String updatedByName) {

        static EmployeeResponse from(
                Employee e, LocalDate today, String username, Partner partner, UserNames.Lookup names) {
            return new EmployeeResponse(
                    e.getId(),
                    e.getCode(),
                    e.getType(),
                    e.getName(),
                    e.getNameKana(),
                    e.getNameRomaji(),
                    e.getGender(),
                    e.getBirthDate(),
                    e.getDeptId(),
                    e.getPositionId(),
                    e.getPartnerId(),
                    partner == null ? null : partner.getCode(),
                    partner == null ? null : partner.getName(),
                    e.getHireDate(),
                    e.getRetireDate(),
                    e.status(today),
                    e.getEmail(),
                    e.getPhone(),
                    e.getPostalCode(),
                    e.getAddress(),
                    e.getNearestStation(),
                    e.getUserId(),
                    username,
                    e.getNote(),
                    e.getVersion(),
                    e.getCreatedAt(),
                    names.name(e.getCreatedBy()),
                    e.getUpdatedAt(),
                    names.name(e.getUpdatedBy()));
        }
    }

    /** 新建 / 编辑。校验规则与前端 employeeFormSchema 保持一致 */
    public record EmployeeRequest(
            @NotBlank(message = "{validation.required}")
            @Size(max = 20, message = "{validation.size}")
            @Pattern(regexp = "[A-Za-z0-9_-]+", message = "{validation.codeFormat}")
            String code,

            @NotNull(message = "{validation.required}") EmployeeType type,

            @NotBlank(message = "{validation.required}") @Size(max = 50, message = "{validation.size}")
            String name,

            /** 全角カタカナ（姓と名の間は空白可） */
            @NotBlank(message = "{validation.required}")
            @Size(max = 100, message = "{validation.size}")
            @Pattern(regexp = "[\\u30A1-\\u30FC\\u3000 ]+", message = "{validation.kana}")
            String nameKana,

            @Schema(nullable = true)
            @Size(max = 100, message = "{validation.size}")
            @Pattern(regexp = "[A-Za-z .,'-]*", message = "{validation.romaji}")
            String nameRomaji,

            @Schema(nullable = true) Gender gender,
            @Schema(nullable = true) LocalDate birthDate,
            @Schema(nullable = true) UUID deptId,
            @Schema(nullable = true) UUID positionId,

            /** 所属会社：協力会社の取引先 ID（BP・個人事業主） */
            @Schema(nullable = true) UUID partnerId,

            @NotNull(message = "{validation.required}") LocalDate hireDate,

            /** 不能早于入社日（Service 中检查） */
            @Schema(nullable = true) LocalDate retireDate,

            @Schema(nullable = true)
            @Size(max = 254, message = "{validation.size}")
            @Email(message = "{validation.email}")
            String email,

            @Schema(nullable = true)
            @Size(max = 20, message = "{validation.size}")
            @Pattern(regexp = "[0-9+() -]*", message = "{validation.phone}")
            String phone,

            /** 123-4567 或 1234567（保存为 123-4567） */
            @Schema(nullable = true) @Pattern(regexp = "(\\d{3}-?\\d{4})?", message = "{validation.postalCode}")
            String postalCode,

            @Schema(nullable = true) @Size(max = 200, message = "{validation.size}")
            String address,

            @Schema(nullable = true) @Size(max = 50, message = "{validation.size}")
            String nearestStation,

            @Schema(nullable = true) UUID userId,

            @Schema(nullable = true) @Size(max = 500, message = "{validation.size}")
            String note,

            /**
             * 同时创建登录账号（可选，需要用户编辑权限；编辑时只限还没有账号的社員）。与 userId（关联已有账号）不能同时指定
             */
            @Schema(nullable = true) @Valid NewAccount account,

            /** 编辑时必填：读取时的版本号（乐观锁）；新建时为空 */
            @Schema(nullable = true) Long version) {

        /** 去掉首尾空白，空字符串视为未填写；郵便番号统一为 123-4567 */
        EmployeeRequest normalized() {
            var zip = blankToNull(postalCode);
            if (zip != null && !zip.contains("-")) zip = zip.substring(0, 3) + "-" + zip.substring(3);
            return new EmployeeRequest(
                    code.trim(),
                    type,
                    name.trim(),
                    nameKana.trim(),
                    blankToNull(nameRomaji),
                    gender,
                    birthDate,
                    deptId,
                    positionId,
                    partnerId,
                    hireDate,
                    retireDate,
                    blankToNull(email),
                    blankToNull(phone),
                    zip,
                    blankToNull(address),
                    blankToNull(nearestStation),
                    userId,
                    blankToNull(note),
                    account,
                    version);
        }

        private static String blankToNull(String s) {
            return s == null || s.isBlank() ? null : s.trim();
        }
    }

    /** 新建社員时同时创建的登录账号：姓名、邮箱、电话取自社員。规则与 EmployeeAccountRequest 相同 */
    public record NewAccount(
            @NotBlank(message = "{validation.required}")
            @Size(min = 3, max = 50, message = "{validation.size}")
            @Pattern(regexp = "[A-Za-z0-9_.@-]+", message = "{validation.username}")
            String username,

            @NotNull(message = "{validation.required}") Set<UUID> roleIds) {}

    /**
     * 从社員画面创建登录账号：姓名、邮箱、电话取自社員。密码由本人通过设置密码链接设置（框架的用户管理同样）。
     *
     * @param version 社員读取时的版本号（乐观锁；创建后社員关联该账号）
     */
    public record EmployeeAccountRequest(
            @NotBlank(message = "{validation.required}")
            @Size(min = 3, max = 50, message = "{validation.size}")
            @Pattern(regexp = "[A-Za-z0-9_.@-]+", message = "{validation.username}")
            String username,

            @NotNull(message = "{validation.required}") Set<UUID> roleIds,
            @NotNull(message = "{validation.required}") Long version) {}

    /** 选择社員的下拉框选项（社員コード・氏名） */
    public record EmployeeOption(UUID id, String code, String name) {}

    /**
     * 列表查询参数。
     *
     * @param keyword 社員コード、氏名、カナ、ローマ字、メール
     * @param deptId 包含下位部署
     * @param status active（在籍）/ retired（退職）
     * @param sort 形如 code.asc / hireDate.desc，默认 code.asc
     */
    public record EmployeeQuery(
            Integer page,
            Integer pageSize,
            String keyword,
            String type,
            UUID deptId,
            UUID positionId,
            String status,
            /** 所属会社（取引先）で絞り込み */
            UUID partnerId,
            /** AI 条件：ai 视图上的 SQL 条件式（AI 筛选生成；需要 AI 的使用权限，以用户的权限只读执行） */
            String aiWhere,
            String sort) {}
}
