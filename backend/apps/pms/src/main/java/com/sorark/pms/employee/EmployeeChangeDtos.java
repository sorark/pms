package com.sorark.pms.employee;

import com.sorark.pms.bank.BankMaster;
import com.sorark.pms.employee.BankAccountDtos.BankAccountRequest;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.util.UUID;

/** 社員情報変更申請（本人がマイページから申請し、人事担当が承認すると反映）。 */
public final class EmployeeChangeDtos {

    private EmployeeChangeDtos() {}

    // ---------------------------------------------------------------- 氏名・生年月日・性別

    /** 申請内容（承認画面で snapshot と同じ項目名で比較する） */
    public record ProfileChange(
            UUID employeeId,
            String name,
            String nameKana,
            @Schema(nullable = true) String nameRomaji,
            @Schema(nullable = true) Gender gender,
            @Schema(nullable = true) LocalDate birthDate,
            @Schema(nullable = true) String reason) {

        ProfileSnapshot values() {
            return new ProfileSnapshot(name, nameKana, nameRomaji, gender, birthDate);
        }
    }

    /** 申請時の現在値 */
    public record ProfileSnapshot(
            String name,
            String nameKana,
            @Schema(nullable = true) String nameRomaji,
            @Schema(nullable = true) Gender gender,
            @Schema(nullable = true) LocalDate birthDate) {

        static ProfileSnapshot of(Employee e) {
            return new ProfileSnapshot(
                    e.getName(), e.getNameKana(), e.getNameRomaji(), e.getGender(), e.getBirthDate());
        }
    }

    /** 申請・再申請。規則は社員の編集（EmployeeRequest）と同じ */
    public record ProfileChangeRequest(
            @NotBlank(message = "{validation.required}") @Size(max = 50, message = "{validation.size}")
            String name,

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

            /** 申請理由（結婚による改姓など、任意） */
            @Schema(nullable = true) @Size(max = 500, message = "{validation.size}")
            String reason) {

        ProfileChange toChange(UUID employeeId) {
            return new ProfileChange(
                    employeeId,
                    name.trim(),
                    nameKana.trim(),
                    blankToNull(nameRomaji),
                    gender,
                    birthDate,
                    blankToNull(reason));
        }
    }

    // ---------------------------------------------------------------- 振込口座

    /** 申請内容 */
    public record BankAccountChange(
            UUID employeeId,
            String bankCode,
            String bankName,
            String branchCode,
            String branchName,
            BankAccountType accountType,
            String accountNumber,
            String accountHolder,
            @Schema(nullable = true) String reason) {

        BankAccountSnapshot values() {
            return new BankAccountSnapshot(
                    bankCode, bankName, branchCode, branchName, accountType, accountNumber, accountHolder);
        }

        /** 口座の登録・変更に使う（normalized 済み） */
        BankAccountRequest toAccount() {
            return new BankAccountRequest(
                    bankCode, bankName, branchCode, branchName, accountType, accountNumber, accountHolder, null);
        }
    }

    /** 申請時の現在の口座（未登録の場合 snapshot は null） */
    public record BankAccountSnapshot(
            String bankCode,
            String bankName,
            String branchCode,
            String branchName,
            BankAccountType accountType,
            String accountNumber,
            String accountHolder) {

        static BankAccountSnapshot of(EmployeeBankAccount a) {
            return new BankAccountSnapshot(
                    a.getBankCode(),
                    a.getBankName(),
                    a.getBranchCode(),
                    a.getBranchName(),
                    a.getAccountType(),
                    a.getAccountNumber(),
                    a.getAccountHolder());
        }
    }

    /** 申請・再申請。規則は口座の登録（BankAccountRequest）と同じ */
    public record BankAccountChangeRequest(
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

            @Schema(nullable = true) @Size(max = 500, message = "{validation.size}")
            String reason) {

        /** 金融機関名・支店名はマスタの名称にする（コードがマスタにない場合は 400） */
        BankAccountChange toChange(UUID employeeId, BankMaster banks) {
            var a = new BankAccountRequest(
                            bankCode, bankName, branchCode, branchName, accountType, accountNumber, accountHolder, null)
                    .normalized();
            a = a.withNames(banks.names(a.bankCode(), a.branchCode()));
            return new BankAccountChange(
                    employeeId,
                    a.bankCode(),
                    a.bankName(),
                    a.branchCode(),
                    a.branchName(),
                    a.accountType(),
                    a.accountNumber(),
                    a.accountHolder(),
                    blankToNull(reason));
        }
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }
}
