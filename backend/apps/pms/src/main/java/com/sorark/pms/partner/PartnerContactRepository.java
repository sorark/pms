package com.sorark.pms.partner;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PartnerContactRepository extends JpaRepository<PartnerContact, UUID> {

    List<PartnerContact> findAllByPartnerId(UUID partnerId);

    Optional<PartnerContact> findByIdAndPartnerId(UUID id, UUID partnerId);
}
