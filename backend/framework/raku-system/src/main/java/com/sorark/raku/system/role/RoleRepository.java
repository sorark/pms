package com.sorark.raku.system.role;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface RoleRepository extends JpaRepository<Role, UUID> {

    Optional<Role> findByCode(String code);

    boolean existsByCode(String code);

    List<Role> findAllByIdIn(Collection<UUID> ids);

    List<Role> findAllByOrderByBuiltInDescCreatedAtAsc();
}
