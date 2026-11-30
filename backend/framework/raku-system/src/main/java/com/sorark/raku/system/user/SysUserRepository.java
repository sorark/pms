package com.sorark.raku.system.user;

import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

public interface SysUserRepository extends JpaRepository<SysUser, UUID>, JpaSpecificationExecutor<SysUser> {

    Optional<SysUser> findByUsernameIgnoreCase(String username);

    boolean existsByUsernameIgnoreCase(String username);

    boolean existsByDeptId(UUID deptId);

    /** 拥有某角色的启用用户数（防止移除最后一个超级管理员） */
    @Query(
            "select count(u) from SysUser u join u.roleIds r where r = :roleId and u.status = com.sorark.raku.system.user.UserStatus.ACTIVE")
    long countActiveByRoleId(UUID roleId);

    /** 删除角色时，把它从所有用户的角色中移除 */
    @Modifying
    @Query(value = "delete from sys.user_role where role_id = :roleId", nativeQuery = true)
    void removeRoleFromAllUsers(UUID roleId);
}
