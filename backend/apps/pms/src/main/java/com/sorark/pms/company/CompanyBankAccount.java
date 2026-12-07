package com.sorark.pms.company;

import com.sorark.pms.employee.BankAccountType;
import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;

/** 自社の振込先口座（請求書に記載）。自社の口座なので金融機関マスタとの照合はしない。 */
@Embeddable
public record CompanyBankAccount(
        @Column(nullable = false, length = 50) String bankName,
        @Column(nullable = false, length = 50) String branchName,

        @Enumerated(EnumType.STRING) @Column(nullable = false, length = 10)
        BankAccountType accountType,

        @Column(nullable = false, length = 7) String accountNumber,
        @Column(nullable = false, length = 40) String accountHolder) {}
