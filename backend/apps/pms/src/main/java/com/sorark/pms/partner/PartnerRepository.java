package com.sorark.pms.partner;

import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

public interface PartnerRepository extends JpaRepository<Partner, UUID>, JpaSpecificationExecutor<Partner> {

    boolean existsByCorporateNumber(String corporateNumber);

    boolean existsByCorporateNumberAndIdNot(String corporateNumber, UUID id);
}
