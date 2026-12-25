package com.sorark.pms.company;

import com.sorark.pms.bank.BankMaster;
import com.sorark.pms.company.CompanyDtos.CompanyBankAccountDto;
import com.sorark.pms.company.CompanyDtos.CompanyRequest;
import com.sorark.pms.company.CompanyDtos.CompanyResponse;
import com.sorark.pms.company.CompanyDtos.PayerAccountDto;
import com.sorark.pms.employee.BankAccountDtos.BankAccountRequest;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.core.error.OptimisticLock;
import com.sorark.raku.core.money.Currencies;
import com.sorark.raku.core.money.Money;
import com.sorark.raku.system.user.UserNames;
import jakarta.persistence.EntityManager;
import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** 自社情報（一行のみ）。未登録の状態から初回保存で作成する。 */
@Service
@Transactional(readOnly = true)
public class CompanyService {

    private final CompanyRepository repository;
    private final UserNames userNames;
    private final EntityManager entityManager;
    private final BankMaster banks;
    private final Currencies currencies;

    public CompanyService(
            CompanyRepository repository,
            UserNames userNames,
            EntityManager entityManager,
            BankMaster banks,
            Currencies currencies) {
        this.repository = repository;
        this.userNames = userNames;
        this.entityManager = entityManager;
        this.banks = banks;
        this.currencies = currencies;
    }

    /** 自社情報（支払・全銀データ用）。未登録は空 */
    public Optional<CompanyProfile> profile() {
        return repository.findById(CompanyProfile.ID);
    }

    public CompanyResponse get() {
        return repository
                .findById(CompanyProfile.ID)
                .map(this::toResponse)
                .orElseGet(() -> new CompanyResponse(
                        "", null, null, null, null, null, List.of(), null, null, null, null, null, null, null));
    }

    @Transactional
    public CompanyResponse save(CompanyRequest request) {
        var r = request.normalized();
        var accounts =
                r.bankAccounts().stream().map(CompanyBankAccountDto::toEntity).toList();
        var payer = payer(r.payer());
        var fee = r.transferFee() == null || r.transferFee().signum() == 0 ? null : r.transferFee();
        if (fee != null) requireScale(fee);
        var current = repository.findById(CompanyProfile.ID);
        CompanyProfile company;
        if (current.isPresent()) {
            company = current.get();
            OptimisticLock.check(r.version(), company.getVersion());
            company.update(r.name(), r.invoiceNumber(), r.postalCode(), r.address(), r.phone(), r.url(), accounts);
            company.updateMailTemplate(r.mailSubject(), r.mailBody());
            company.updatePayment(payer, fee);
        } else {
            // 初回：他の人が同時に作成した場合は主キー重複になる
            if (r.version() != null) OptimisticLock.check(r.version(), -1);
            // ID が固定なので save（merge）ではなく persist で新規登録する（merge だと版本号が 1 になる）
            company = new CompanyProfile(
                    r.name(), r.invoiceNumber(), r.postalCode(), r.address(), r.phone(), r.url(), accounts);
            // 登録前に設定する（登録後に変えると版本号が 1 になる）
            company.updateMailTemplate(r.mailSubject(), r.mailBody());
            company.updatePayment(payer, fee);
            entityManager.persist(company);
        }
        repository.flush();
        return toResponse(company);
    }

    private CompanyResponse toResponse(CompanyProfile c) {
        return new CompanyResponse(
                c.getName(),
                c.getInvoiceNumber(),
                c.getPostalCode(),
                c.getAddress(),
                c.getPhone(),
                c.getUrl(),
                c.getBankAccounts().stream().map(CompanyBankAccountDto::of).toList(),
                PayerAccountDto.of(c.getPayer()),
                c.getTransferFee() == null ? null : Money.scaled(c.getTransferFee(), currencies.defaultCurrency()),
                c.getMailSubject(),
                c.getMailBody(),
                c.getVersion(),
                c.getUpdatedAt(),
                userNames.of(c).name(c.getUpdatedBy()));
    }

    /** 振込元：金融機関・支店はマスタで確認して名称をそろえ、依頼人名は口座名義と同じ規則で変換する */
    private PayerAccount payer(PayerAccountDto p) {
        if (p == null) return null;
        var names = banks.names(p.bankCode().trim(), p.branchCode().trim(), "payer.");
        var name = BankAccountRequest.holder(p.clientName());
        if (!BankAccountRequest.HOLDER.matcher(name).matches())
            throw ApiException.badRequest("validation.accountHolder").withField("payer.clientName");
        var number = p.accountNumber().trim();
        return new PayerAccount(
                p.clientCode().trim(),
                name,
                p.bankCode().trim(),
                names.bankName(),
                p.branchCode().trim(),
                names.branchName(),
                p.accountType(),
                "0".repeat(Math.max(0, 7 - number.length())) + number);
    }

    private void requireScale(BigDecimal amount) {
        var currency = currencies.defaultCurrency();
        if (amount.stripTrailingZeros().scale() > Money.digits(currency))
            throw new ApiException(
                            org.springframework.http.HttpStatus.BAD_REQUEST,
                            Money.SCALE_ERROR,
                            currency.getCurrencyCode(),
                            Money.digits(currency))
                    .withField("transferFee");
    }
}
