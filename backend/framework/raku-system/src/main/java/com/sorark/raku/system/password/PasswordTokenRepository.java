package com.sorark.raku.system.password;

import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

interface PasswordTokenRepository extends JpaRepository<PasswordToken, UUID> {

    Optional<PasswordToken> findByTokenHash(String tokenHash);

    /** 同一用户未使用的令牌作废（发出新链接、设置密码后） */
    @Modifying
    @Query("delete from PasswordToken t where t.userId = :userId and t.usedAt is null")
    void deleteUnused(UUID userId);
}
