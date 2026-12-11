package com.sorark.pms.employee;

import com.sorark.pms.bank.BankDtos.BankNames;
import com.sorark.raku.system.user.UserNames;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.text.Normalizer;
import java.time.Instant;
import java.util.Locale;
import java.util.UUID;

/** 振込口座接口的请求 / 响应，字段与前端 types/bank-account.ts 对齐。 */
public final class BankAccountDtos {

    private BankAccountDtos() {}

    public record BankAccountResponse(
            UUID id,
            UUID employeeId,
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

        static BankAccountResponse from(EmployeeBankAccount a, UserNames.Lookup names) {
            return new BankAccountResponse(
                    a.getId(),
                    a.getEmployeeId(),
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

    /**
     * 登録 / 変更。规则与前端 bankAccountFormSchema 一致。金融機関・支店はマスタ（BankMaster）にあるコードのみ、
     * 名称はマスタのものを保存する。
     *
     * @param accountNumber 1〜7 桁（保存时前面补 0 为 7 桁）
     * @param accountHolder 口座名義：全角カタカナ・英大文字・数字・スペース・（）．－／，。 平假名、半角カナ、小写字母自动转换
     * @param version 变更时必填：读取时的版本号（乐观锁）；登録时为空
     */
    public record BankAccountRequest(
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
            String accountNumber,

            @NotBlank(message = "{validation.required}") @Size(max = 40, message = "{validation.size}")
            String accountHolder,

            @Schema(nullable = true) Long version) {

        /** 口座名義に使える文字（変換後） */
        public static final java.util.regex.Pattern HOLDER =
                java.util.regex.Pattern.compile("[\\u30A1-\\u30FCA-Z0-9 ().,/-]+");

        /** 前后空白去除、口座番号 7 桁化、口座名義の変換（平假名→片假名、半角カナ→全角、英字→大写、全角空格→半角） */
        public BankAccountRequest normalized() {
            var number = accountNumber.trim();
            return new BankAccountRequest(
                    bankCode.trim(),
                    bankName.trim(),
                    branchCode.trim(),
                    branchName.trim(),
                    accountType,
                    "0".repeat(Math.max(0, 7 - number.length())) + number,
                    holder(accountHolder),
                    version);
        }

        /** 金融機関名・支店名をマスタの名称にする */
        public BankAccountRequest withNames(BankNames names) {
            return new BankAccountRequest(
                    bankCode,
                    names.bankName(),
                    branchCode,
                    names.branchName(),
                    accountType,
                    accountNumber,
                    accountHolder,
                    version);
        }

        public static String holder(String v) {
            var s = Normalizer.normalize(v.trim(), Normalizer.Form.NFKC);
            var sb = new StringBuilder(s.length());
            for (var c : s.toCharArray()) {
                if (c >= 'ぁ' && c <= 'ゖ') c = (char) (c + 0x60); // 平假名 → 片假名
                sb.append(c);
            }
            return sb.toString().toUpperCase(Locale.ROOT).replaceAll("\\s+", " ");
        }
    }
}
