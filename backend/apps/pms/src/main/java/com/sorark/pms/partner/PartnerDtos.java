package com.sorark.pms.partner;

import com.sorark.pms.employee.BankAccountType;
import com.sorark.raku.system.user.UserNames;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.Locale;
import java.util.UUID;

/** 取引先・先方担当者接口的请求 / 响应，字段与前端 types/partner.ts 对齐。 */
public final class PartnerDtos {

    private PartnerDtos() {}

    /** 自社担当の表示（社員コード・氏名）。社員が削除された場合は null */
    public record OwnerInfo(String code, String name) {}

    public record PartnerResponse(
            UUID id,
            String code,
            String name,
            String nameKana,
            @Schema(nullable = true) String shortName,
            @Schema(nullable = true) String nameEn,
            @Schema(nullable = true) String shortNameEn,
            boolean customer,
            boolean supplier,
            @Schema(nullable = true) String representative,
            @Schema(nullable = true) String corporateNumber,
            @Schema(nullable = true) String invoiceNumber,
            @Schema(nullable = true) String postalCode,
            @Schema(nullable = true) String address,
            @Schema(nullable = true) String phone,
            @Schema(nullable = true) String fax,
            @Schema(nullable = true) String url,
            @Schema(nullable = true) Integer closingDay,
            @Schema(nullable = true) Integer paymentMonth,
            @Schema(nullable = true) Integer paymentDay,
            /** 振込手数料の負担 */
            TransferFeeBearer transferFeeBearer,
            @Schema(nullable = true) UUID ownerId,
            @Schema(nullable = true) OwnerInfo owner,
            PartnerStatus status,
            @Schema(nullable = true) String note,
            long version,
            Instant createdAt,
            @Schema(nullable = true) String createdByName,
            Instant updatedAt,
            @Schema(nullable = true) String updatedByName) {

        static PartnerResponse from(Partner p, OwnerInfo owner, UserNames.Lookup names) {
            return new PartnerResponse(
                    p.getId(),
                    p.getCode(),
                    p.getName(),
                    p.getNameKana(),
                    p.getShortName(),
                    p.getNameEn(),
                    p.getShortNameEn(),
                    p.isCustomer(),
                    p.isSupplier(),
                    p.getRepresentative(),
                    p.getCorporateNumber(),
                    p.getInvoiceNumber(),
                    p.getPostalCode(),
                    p.getAddress(),
                    p.getPhone(),
                    p.getFax(),
                    p.getUrl(),
                    p.getClosingDay(),
                    p.getPaymentMonth(),
                    p.getPaymentDay(),
                    p.getTransferFeeBearer(),
                    p.getOwnerId(),
                    owner,
                    p.getStatus(),
                    p.getNote(),
                    p.getVersion(),
                    p.getCreatedAt(),
                    names.name(p.getCreatedBy()),
                    p.getUpdatedAt(),
                    names.name(p.getUpdatedBy()));
        }
    }

    /**
     * 新建 / 编辑。校验规则与前端 partnerFormSchema 一致（コードは自動採番のため含まない）。
     * 区分は少なくとも一方、支払条件（締日・支払月・支払日）は 3 項目とも指定するかすべて空（Service で検査）
     */
    public record PartnerRequest(
            @NotBlank(message = "{validation.required}") @Size(max = 100, message = "{validation.size}")
            String name,

            /** 全角カタカナ・英数字・空白 */
            @NotBlank(message = "{validation.required}")
            @Size(max = 200, message = "{validation.size}")
            @Pattern(regexp = "[\\u30A1-\\u30FC\\u3000 A-Za-z0-9]+", message = "{validation.partnerKana}")
            String nameKana,

            @Schema(nullable = true) @Size(max = 50, message = "{validation.size}")
            String shortName,

            @Schema(nullable = true)
            @Size(max = 200, message = "{validation.size}")
            @Pattern(regexp = "[\\x20-\\x7E]*", message = "{validation.english}")
            String nameEn,

            @Schema(nullable = true)
            @Size(max = 50, message = "{validation.size}")
            @Pattern(regexp = "[\\x20-\\x7E]*", message = "{validation.english}")
            String shortNameEn,

            boolean customer,
            boolean supplier,

            @Schema(nullable = true) @Size(max = 50, message = "{validation.size}")
            String representative,

            /** 13 桁（チェックデジットは Service で検査） */
            @Schema(nullable = true) @Pattern(regexp = "(\\d{13})?", message = "{validation.corporateNumber}")
            String corporateNumber,

            /** T + 13 桁 */
            @Schema(nullable = true) @Pattern(regexp = "([Tt]\\d{13})?", message = "{validation.invoiceNumber}")
            String invoiceNumber,

            /** 123-4567 或 1234567（保存为 123-4567） */
            @Schema(nullable = true) @Pattern(regexp = "(\\d{3}-?\\d{4})?", message = "{validation.postalCode}")
            String postalCode,

            @Schema(nullable = true) @Size(max = 200, message = "{validation.size}")
            String address,

            @Schema(nullable = true)
            @Size(max = 20, message = "{validation.size}")
            @Pattern(regexp = "[0-9+() -]*", message = "{validation.phone}")
            String phone,

            @Schema(nullable = true)
            @Size(max = 20, message = "{validation.size}")
            @Pattern(regexp = "[0-9+() -]*", message = "{validation.phone}")
            String fax,

            @Schema(nullable = true)
            @Size(max = 200, message = "{validation.size}")
            @Pattern(regexp = "(https?://\\S+)?", message = "{validation.url}")
            String url,

            /** 締日 1〜31（31 = 末日） */
            @Schema(nullable = true)
            @Min(value = 1, message = "{validation.range}")
            @Max(value = 31, message = "{validation.range}")
            Integer closingDay,

            /** 支払月 0 当月 / 1 翌月 / 2 翌々月 / 3 3ヶ月後 */
            @Schema(nullable = true)
            @Min(value = 0, message = "{validation.range}")
            @Max(value = 3, message = "{validation.range}")
            Integer paymentMonth,

            /** 支払日 1〜31（31 = 末日） */
            @Schema(nullable = true)
            @Min(value = 1, message = "{validation.range}")
            @Max(value = 31, message = "{validation.range}")
            Integer paymentDay,

            /** 振込手数料の負担（省略は当方負担） */
            @Schema(nullable = true) TransferFeeBearer transferFeeBearer,

            @Schema(nullable = true) UUID ownerId,
            @NotNull(message = "{validation.required}") PartnerStatus status,

            @Schema(nullable = true) @Size(max = 1000, message = "{validation.size}")
            String note,

            /** 编辑时必填：读取时的版本号（乐观锁）；新建时为空 */
            @Schema(nullable = true) Long version) {

        /** 去掉首尾空白，空字符串视为未填写；郵便番号は 123-4567、登録番号の T は大文字 */
        PartnerRequest normalized() {
            var zip = blank(postalCode);
            if (zip != null && !zip.contains("-")) zip = zip.substring(0, 3) + "-" + zip.substring(3);
            var invoice = blank(invoiceNumber);
            return new PartnerRequest(
                    name.trim(),
                    nameKana.trim(),
                    blank(shortName),
                    blank(nameEn),
                    blank(shortNameEn),
                    customer,
                    supplier,
                    blank(representative),
                    blank(corporateNumber),
                    invoice == null ? null : invoice.toUpperCase(Locale.ROOT),
                    zip,
                    blank(address),
                    blank(phone),
                    blank(fax),
                    blank(url),
                    closingDay,
                    paymentMonth,
                    paymentDay,
                    transferFeeBearer == null ? TransferFeeBearer.OURS : transferFeeBearer,
                    ownerId,
                    status,
                    blank(note),
                    version);
        }
    }

    /**
     * 列表查询参数。
     *
     * @param keyword コード、名称、カナ、略称、英語名、法人番号
     * @param type customer（顧客）/ supplier（協力会社）
     * @param status active / stopped
     * @param sort 形如 code.asc / nameKana.asc / updatedAt.desc，默认 code.asc
     */
    public record PartnerQuery(
            Integer page,
            Integer pageSize,
            String keyword,
            String type,
            String status,
            UUID ownerId,
            /** AI 条件：ai 视图上的 SQL 条件式（AI 筛选生成；需要 AI 的使用权限，以用户的权限只读执行） */
            String aiWhere,
            String sort) {}

    /** 選択用の取引先（所属会社の下拉框など）：コード・名称のみ */
    public record PartnerOption(UUID id, String code, String name) {}

    // ---------------------------------------------------------------- 振込口座

    /** 取引先の振込口座。登録・変更の请求は社員の口座と同じ BankAccountRequest */
    public record PartnerBankAccountResponse(
            UUID id,
            UUID partnerId,
            String bankCode,
            String bankName,
            String branchCode,
            String branchName,
            BankAccountType accountType,
            String accountNumber,
            String accountHolder,
            long version,
            Instant createdAt,
            @Schema(nullable = true) String createdByName,
            Instant updatedAt,
            @Schema(nullable = true) String updatedByName) {

        static PartnerBankAccountResponse from(PartnerBankAccount a, UserNames.Lookup names) {
            return new PartnerBankAccountResponse(
                    a.getId(),
                    a.getPartnerId(),
                    a.getBankCode(),
                    a.getBankName(),
                    a.getBranchCode(),
                    a.getBranchName(),
                    a.getAccountType(),
                    a.getAccountNumber(),
                    a.getAccountHolder(),
                    a.getVersion(),
                    a.getCreatedAt(),
                    names.name(a.getCreatedBy()),
                    a.getUpdatedAt(),
                    names.name(a.getUpdatedBy()));
        }
    }

    // ---------------------------------------------------------------- 先方担当者

    public record ContactResponse(
            UUID id,
            UUID partnerId,
            String name,
            @Schema(nullable = true) String nameKana,
            @Schema(nullable = true) String department,
            @Schema(nullable = true) String title,
            @Schema(nullable = true) String email,
            @Schema(nullable = true) String phone,
            @Schema(nullable = true) String mobile,
            boolean primary,
            @Schema(nullable = true) String note,
            long version,
            Instant createdAt,
            @Schema(nullable = true) String createdByName,
            Instant updatedAt,
            @Schema(nullable = true) String updatedByName) {

        static ContactResponse from(PartnerContact c, UserNames.Lookup names) {
            return new ContactResponse(
                    c.getId(),
                    c.getPartnerId(),
                    c.getName(),
                    c.getNameKana(),
                    c.getDepartment(),
                    c.getTitle(),
                    c.getEmail(),
                    c.getPhone(),
                    c.getMobile(),
                    c.isPrimary(),
                    c.getNote(),
                    c.getVersion(),
                    c.getCreatedAt(),
                    names.name(c.getCreatedBy()),
                    c.getUpdatedAt(),
                    names.name(c.getUpdatedBy()));
        }
    }

    /** 新建 / 编辑。规则与前端 contactFormSchema 一致；主担当にすると他の担当者の主担当は外れる */
    public record ContactRequest(
            @NotBlank(message = "{validation.required}") @Size(max = 50, message = "{validation.size}")
            String name,

            @Schema(nullable = true)
            @Size(max = 100, message = "{validation.size}")
            @Pattern(regexp = "[\\u30A1-\\u30FC\\u3000 ]*", message = "{validation.kana}")
            String nameKana,

            @Schema(nullable = true) @Size(max = 100, message = "{validation.size}")
            String department,

            @Schema(nullable = true) @Size(max = 50, message = "{validation.size}")
            String title,

            @Schema(nullable = true)
            @Size(max = 254, message = "{validation.size}")
            @Email(message = "{validation.email}")
            String email,

            @Schema(nullable = true)
            @Size(max = 20, message = "{validation.size}")
            @Pattern(regexp = "[0-9+() -]*", message = "{validation.phone}")
            String phone,

            @Schema(nullable = true)
            @Size(max = 20, message = "{validation.size}")
            @Pattern(regexp = "[0-9+() -]*", message = "{validation.phone}")
            String mobile,

            boolean primary,

            @Schema(nullable = true) @Size(max = 500, message = "{validation.size}")
            String note,

            @Schema(nullable = true) Long version) {

        ContactRequest normalized() {
            return new ContactRequest(
                    name.trim(),
                    blank(nameKana),
                    blank(department),
                    blank(title),
                    blank(email),
                    blank(phone),
                    blank(mobile),
                    primary,
                    blank(note),
                    version);
        }
    }

    private static String blank(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }
}
