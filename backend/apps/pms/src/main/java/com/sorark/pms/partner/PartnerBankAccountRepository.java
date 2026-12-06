package com.sorark.pms.partner;

import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PartnerBankAccountRepository extends JpaRepository<PartnerBankAccount, UUID> {

    Optional<PartnerBankAccount> findByPartnerId(UUID partnerId);
}
