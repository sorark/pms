package com.sorark.pms.company;

import com.sorark.pms.employee.BankAccountType;
import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;

/**
 * 振込元（全銀 総合振込データの依頼人）：委託者コード（銀行が付与する 10 桁）・依頼人名（カナ、口座名義と同じ文字）・振込元口座。
 * 金融機関・支店はマスタのコードと名称。全項目そろっているか、すべて空（列がすべて null のとき null）。
 */
@Embeddable
public record PayerAccount(
        @Column(name = "payer_client_code", length = 10) String clientCode,
        @Column(name = "payer_client_name", length = 40) String clientName,
        @Column(name = "payer_bank_code", length = 4) String bankCode,
        @Column(name = "payer_bank_name", length = 50) String bankName,
        @Column(name = "payer_branch_code", length = 3) String branchCode,
        @Column(name = "payer_branch_name", length = 50) String branchName,

        @Enumerated(EnumType.STRING) @Column(name = "payer_account_type", length = 10)
        BankAccountType accountType,

        @Column(name = "payer_account_number", length = 7) String accountNumber) {}
