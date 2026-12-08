package com.sorark.pms.company;

import com.sorark.pms.company.CompanyDtos.CompanyBankAccountDto;
import com.sorark.pms.company.CompanyDtos.CompanyRequest;
import com.sorark.pms.company.CompanyDtos.CompanyResponse;
import com.sorark.raku.core.error.OptimisticLock;
import com.sorark.raku.system.user.UserNames;
import jakarta.persistence.EntityManager;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** 自社情報（一行のみ）。未登録の状態から初回保存で作成する。 */
@Service
@Transactional(readOnly = true)
public class CompanyService {

    private final CompanyRepository repository;
    private final UserNames userNames;
    private final EntityManager entityManager;

    public CompanyService(CompanyRepository repository, UserNames userNames, EntityManager entityManager) {
        this.repository = repository;
        this.userNames = userNames;
        this.entityManager = entityManager;
    }

    public CompanyResponse get() {
        return repository
                .findById(CompanyProfile.ID)
                .map(this::toResponse)
                .orElseGet(
                        () -> new CompanyResponse("", null, null, null, null, List.of(), null, null, null, null, null));
    }

    @Transactional
    public CompanyResponse save(CompanyRequest request) {
        var r = request.normalized();
        var accounts =
                r.bankAccounts().stream().map(CompanyBankAccountDto::toEntity).toList();
        var current = repository.findById(CompanyProfile.ID);
        CompanyProfile company;
        if (current.isPresent()) {
            company = current.get();
            OptimisticLock.check(r.version(), company.getVersion());
            company.update(r.name(), r.invoiceNumber(), r.postalCode(), r.address(), r.phone(), accounts);
        } else {
            // 初回：他の人が同時に作成した場合は主キー重複になる
            if (r.version() != null) OptimisticLock.check(r.version(), -1);
            // ID が固定なので save（merge）ではなく persist で新規登録する（merge だと版本号が 1 になる）
            company = new CompanyProfile(r.name(), r.invoiceNumber(), r.postalCode(), r.address(), r.phone(), accounts);
            entityManager.persist(company);
        }
        company.updateMailTemplate(r.mailSubject(), r.mailBody());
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
                c.getBankAccounts().stream().map(CompanyBankAccountDto::of).toList(),
                c.getMailSubject(),
                c.getMailBody(),
                c.getVersion(),
                c.getUpdatedAt(),
                userNames.of(c).name(c.getUpdatedBy()));
    }
}
