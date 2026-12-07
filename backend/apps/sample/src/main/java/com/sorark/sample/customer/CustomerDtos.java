package com.sorark.sample.customer;

import com.sorark.raku.core.money.Money;
import com.sorark.raku.system.user.UserNames;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.Currency;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/** 客户接口的请求 / 响应结构，字段与前端 types/customer.ts 对齐。 */
public final class CustomerDtos {

    private CustomerDtos() {}

    public record CustomerResponse(
            UUID id,
            String name,
            String email,
            CustomerLevel level,
            CustomerStatus status,
            /** 信用额度（JSON 中为字符串，小数位按币种统一） */
            @Schema(nullable = true) BigDecimal creditLimit,
            Currency currency,
            List<CustomerContact> contacts,
            long version,
            Instant createdAt,
            @Schema(nullable = true) String createdByName,
            Instant updatedAt,
            @Schema(nullable = true) String updatedByName) {

        static CustomerResponse from(Customer c, UserNames.Lookup names) {
            return new CustomerResponse(
                    c.getId(),
                    c.getName(),
                    c.getEmail(),
                    c.getLevel(),
                    c.getStatus(),
                    Money.scaled(c.getCreditLimit(), c.getCurrency()),
                    c.getCurrency(),
                    c.getContacts(),
                    c.getVersion(),
                    c.getCreatedAt(),
                    names.name(c.getCreatedBy()),
                    c.getUpdatedAt(),
                    names.name(c.getUpdatedBy()));
        }
    }

    /** 新建 / 编辑。校验规则与前端 customerFormSchema 保持一致 */
    public record CustomerRequest(
            @NotBlank(message = "{validation.required}") @Size(min = 2, max = 20, message = "{validation.size}")
            String name,

            @NotBlank(message = "{validation.required}") @Email(message = "{validation.email}")
            String email,

            @NotNull(message = "{validation.required}") CustomerLevel level,
            @NotNull(message = "{validation.required}") CustomerStatus status,

            /** 可为空；小数位不能超过币种允许的位数（Service 中 Money.requireScale） */
            @Schema(nullable = true)
            @DecimalMin(value = "0", message = "{validation.amountMin}")
            @Digits(integer = 13, fraction = 2, message = "{validation.amount}")
            BigDecimal creditLimit,

            /** 可省略：省略时为系统默认币种（raku.money.currencies 的第一个） */
            @Schema(nullable = true) Currency currency,

            /** 联系人（明细行，最多 20 人）；省略时为没有联系人。错误的字段名形如 contacts[0].name */
            @Schema(nullable = true) @Size(max = 20, message = "{validation.size}")
            List<@Valid CustomerContact> contacts,

            /** 编辑时必填：读取时的版本号（乐观锁）；新建时为空 */
            @Schema(nullable = true) Long version) {

        CustomerRequest normalized() {
            var list = contacts == null
                    ? List.<CustomerContact>of()
                    : contacts.stream().map(CustomerContact::normalized).toList();
            return new CustomerRequest(name.trim(), email.trim(), level, status, creditLimit, currency, list, version);
        }
    }

    /**
     * 列表查询参数。
     *
     * @param page 从 1 开始
     * @param sort 形如 createdAt.desc / name.asc
     */
    public record CustomerQuery(
            Integer page, Integer pageSize, String keyword, String level, String status, String sort) {}

    /** 导出：与列表相同的筛选条件（不分页） */
    public record CustomerExportRequest(
            @Schema(nullable = true) String keyword,
            @Schema(nullable = true) String level,
            @Schema(nullable = true) String status) {}

    /** 导入：先用 POST /api/files 上传 CSV，再提交文件 ID */
    public record CustomerImportRequest(
            @NotNull(message = "{validation.required}") UUID fileId) {}

    /**
     * 给客户发送邮件（收件人为客户的邮箱）。
     *
     * @param attachmentIds 附件（先用 POST /api/files 上传），最多 5 个
     */
    public record CustomerMailRequest(
            @NotBlank(message = "{validation.required}") @Size(max = 200, message = "{validation.size}")
            String subject,

            @NotBlank(message = "{validation.required}") @Size(max = 5000, message = "{validation.size}")
            String text,

            @Schema(nullable = true) @Size(max = 5, message = "{validation.size}")
            List<UUID> attachmentIds) {

        public List<UUID> attachments() {
            return attachmentIds == null
                    ? List.of()
                    : attachmentIds.stream().distinct().toList();
        }
    }

    /**
     * 把客户分享给其他用户（系统内通知）。
     *
     * @param userIds 通知谁（选择用户的下拉框）
     * @param mail 是否同时发送邮件（省略为否）
     */
    public record CustomerShareRequest(
            @NotEmpty(message = "{validation.required}") @Size(max = 50, message = "{validation.size}")
            Set<UUID> userIds,

            @Schema(nullable = true) Boolean mail) {}

    /** @param notified 实际通知的人数（不含自己、已禁用的用户） */
    public record CustomerShareResponse(int notified) {}
}
