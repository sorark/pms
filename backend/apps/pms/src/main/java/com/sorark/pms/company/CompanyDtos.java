package com.sorark.pms.company;

import com.sorark.pms.employee.BankAccountType;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Locale;

/** 自社情報接口的请求 / 响应，字段与前端 types/company.ts 对齐。 */
public final class CompanyDtos {

    private CompanyDtos() {}

    public record CompanyBankAccountDto(
            @NotBlank(message = "{validation.required}") @Size(max = 50, message = "{validation.size}")
            String bankName,

            @NotBlank(message = "{validation.required}") @Size(max = 50, message = "{validation.size}")
            String branchName,

            @NotNull(message = "{validation.required}") BankAccountType accountType,

            /** 1〜7 桁（保存时前面补 0 为 7 桁） */
            @NotBlank(message = "{validation.required}")
            @Pattern(regexp = "\\d{1,7}", message = "{validation.accountNumber}")
            String accountNumber,

            @NotBlank(message = "{validation.required}") @Size(max = 40, message = "{validation.size}")
            String accountHolder) {

        CompanyBankAccount toEntity() {
            var number = accountNumber.trim();
            return new CompanyBankAccount(
                    bankName.trim(),
                    branchName.trim(),
                    accountType,
                    "0".repeat(Math.max(0, 7 - number.length())) + number,
                    accountHolder.trim());
        }

        static CompanyBankAccountDto of(CompanyBankAccount a) {
            return new CompanyBankAccountDto(
                    a.bankName(), a.branchName(), a.accountType(), a.accountNumber(), a.accountHolder());
        }
    }

    /**
     * 振込元（全銀 総合振込データの依頼人）。金融機関・支店はマスタにあるコードのみ（名称はマスタのものを保存）。
     *
     * @param clientCode 委託者コード（銀行が付与する 10 桁）
     * @param clientName 依頼人名（カナ。口座名義と同じ文字、平仮名・半角カナ・小文字は変換）
     * @param accountNumber 1〜7 桁（保存时前面补 0 为 7 桁）
     */
    public record PayerAccountDto(
            @NotBlank(message = "{validation.required}")
            @Pattern(regexp = "\\d{10}", message = "{validation.clientCode}")
            String clientCode,

            @NotBlank(message = "{validation.required}") @Size(max = 40, message = "{validation.size}")
            String clientName,

            @NotBlank(message = "{validation.required}") @Pattern(regexp = "\\d{4}", message = "{validation.bankCode}")
            String bankCode,

            @NotBlank(message = "{validation.required}") @Size(max = 50, message = "{validation.size}")
            String bankName,

            @NotBlank(message = "{validation.required}")
            @Pattern(regexp = "\\d{3}", message = "{validation.branchCode}")
            String branchCode,

            @NotBlank(message = "{validation.required}") @Size(max = 50, message = "{validation.size}")
            String branchName,

            @NotNull(message = "{validation.required}") BankAccountType accountType,

            @NotBlank(message = "{validation.required}")
            @Pattern(regexp = "\\d{1,7}", message = "{validation.accountNumber}")
            String accountNumber) {

        static PayerAccountDto of(PayerAccount a) {
            return a == null
                    ? null
                    : new PayerAccountDto(
                            a.clientCode(),
                            a.clientName(),
                            a.bankCode(),
                            a.bankName(),
                            a.branchCode(),
                            a.branchName(),
                            a.accountType(),
                            a.accountNumber());
        }
    }

    /** 未登録のときは name が空、version が null */
    public record CompanyResponse(
            String name,
            @Schema(nullable = true) String invoiceNumber,
            @Schema(nullable = true) String postalCode,
            @Schema(nullable = true) String address,
            @Schema(nullable = true) String phone,
            @Schema(nullable = true) String url,
            List<CompanyBankAccountDto> bankAccounts,
            /** 振込元（全銀 総合振込データ）。未設定は null */
            @Schema(nullable = true) PayerAccountDto payer,
            /** 先方負担の取引先に振り込むとき差し引く振込手数料の既定額（既定の通貨） */
            @Schema(nullable = true) BigDecimal transferFee,
            /** 請求書送付メールのテンプレート（空は既定の文面） */
            @Schema(nullable = true) String mailSubject,
            @Schema(nullable = true) String mailBody,
            @Schema(nullable = true) Long version,
            @Schema(nullable = true) Instant updatedAt,
            @Schema(nullable = true) String updatedByName) {}

    /** 规则与前端 companyFormSchema 一致 */
    public record CompanyRequest(
            @NotBlank(message = "{validation.required}") @Size(max = 200, message = "{validation.size}")
            String name,

            /** T + 13 桁 */
            @Schema(nullable = true) @Pattern(regexp = "([Tt]\\d{13})?", message = "{validation.invoiceNumber}")
            String invoiceNumber,

            /** 123-4567 或 1234567（保存为 123-4567） */
            @Schema(nullable = true) @Pattern(regexp = "(\\d{3}-?\\d{4})?", message = "{validation.postalCode}")
            String postalCode,

            @Schema(nullable = true) @Size(max = 300, message = "{validation.size}")
            String address,

            @Schema(nullable = true)
            @Size(max = 20, message = "{validation.size}")
            @Pattern(regexp = "[0-9+() -]*", message = "{validation.phone}")
            String phone,

            /** ホームページ（http:// または https://） */
            @Schema(nullable = true)
            @Size(max = 200, message = "{validation.size}")
            @Pattern(regexp = "(https?://\\S+)?", message = "{validation.url}")
            String url,

            @NotNull(message = "{validation.required}") @Size(max = 5, message = "{validation.size}")
            List<@Valid @NotNull CompanyBankAccountDto> bankAccounts,

            /** 振込元（全銀 総合振込データ）。空は未設定 */
            @Schema(nullable = true) @Valid PayerAccountDto payer,

            /** 先方負担の取引先に振り込むとき差し引く振込手数料の既定額（既定の通貨）。空は 0 */
            @Schema(nullable = true)
            @DecimalMin(value = "0", message = "{validation.range}")
            @Digits(integer = 13, fraction = 2, message = "{validation.amount}")
            BigDecimal transferFee,

            /** 請求書送付メールの件名テンプレート（空は既定の文面） */
            @Schema(nullable = true) @Size(max = 200, message = "{validation.size}")
            String mailSubject,

            /** 本文テンプレート */
            @Schema(nullable = true) @Size(max = 4000, message = "{validation.size}")
            String mailBody,

            /** 初回登録時は空、以降は読み取り時の版本号（乐观锁） */
            @Schema(nullable = true) Long version) {

        CompanyRequest normalized() {
            var zip = blank(postalCode);
            if (zip != null && !zip.contains("-")) zip = zip.substring(0, 3) + "-" + zip.substring(3);
            var invoice = blank(invoiceNumber);
            return new CompanyRequest(
                    name.trim(),
                    invoice == null ? null : invoice.toUpperCase(Locale.ROOT),
                    zip,
                    blank(address),
                    blank(phone),
                    blank(url),
                    bankAccounts,
                    payer,
                    transferFee,
                    blank(mailSubject),
                    mailBody == null || mailBody.isBlank() ? null : mailBody.strip(),
                    version);
        }
    }

    private static String blank(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }
}
