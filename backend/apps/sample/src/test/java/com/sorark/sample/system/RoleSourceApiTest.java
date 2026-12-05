package com.sorark.sample.system;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.sorark.raku.system.permission.PermissionHolders;
import com.sorark.raku.system.role.RoleRepository;
import com.sorark.raku.system.user.SysUserRepository;
import com.sorark.sample.ApiTestSupport;
import com.sorark.sample.TestRoleSource;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.hamcrest.Matchers;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * 框架的自动分配角色（RoleSource）：有效角色 = 手动 ∪ 自动。
 * 演示数据：user3 只有 viewer（customer:view），user2 有 approver（customer:approve）。
 */
class RoleSourceApiTest extends ApiTestSupport {

    @Autowired
    TestRoleSource source;

    @Autowired
    RoleRepository roles;

    @Autowired
    SysUserRepository users;

    @Autowired
    PermissionHolders holders;

    @Autowired
    JdbcClient jdbc;

    @AfterEach
    void clear() {
        source.clear();
    }

    private UUID roleId(String code) {
        return roles.findAll().stream()
                .filter(r -> r.getCode().equals(code))
                .findFirst()
                .orElseThrow()
                .getId();
    }

    private UUID userId(String username) {
        return users.findByUsernameIgnoreCase(username).orElseThrow().getId();
    }

    private String me(String token) throws Exception {
        return mvc.perform(get("/api/auth/me").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();
    }

    @Test
    void autoRolesAreAddedToPermissionsImmediately() throws Exception {
        var user3 = login("user3", "viewer123");
        assertThat(JsonPath.<List<String>>read(me(user3), "$.permissions")).doesNotContain("customer:approve");

        source.assign(userId("user3"), roleId("approver"), "テスト：承認担当");
        var body = me(user3);
        assertThat(JsonPath.<List<String>>read(body, "$.roles")).contains("approver", "viewer");
        assertThat(JsonPath.<List<String>>read(body, "$.permissions")).contains("customer:approve");

        // 条件が変わると次のリクエストから外れる
        source.clear();
        assertThat(JsonPath.<List<String>>read(me(user3), "$.permissions")).doesNotContain("customer:approve");
    }

    @Test
    void builtInRolesCannotBeAssignedBySource() throws Exception {
        source.assign(userId("user3"), roleId("admin"), "テスト：管理者");
        var body = me(login("user3", "viewer123"));
        assertThat(JsonPath.<List<String>>read(body, "$.permissions")).doesNotContain("*");
        assertThat(JsonPath.<List<String>>read(body, "$.roles")).containsExactly("viewer");
    }

    @Test
    void userListShowsAutoRolesAndFiltersByThem() throws Exception {
        var approver = roleId("approver");
        source.assign(userId("user3"), approver, "テスト：承認担当");
        mvc.perform(get("/api/system/users")
                        .param("roleId", approver.toString())
                        .param("pageSize", "50")
                        .header(HttpHeaders.AUTHORIZATION, adminToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.list[*].username", Matchers.containsInAnyOrder("user2", "user3")))
                .andExpect(jsonPath("$.list[?(@.username=='user3')].autoRoles[0].source")
                        .value("テスト：承認担当"))
                .andExpect(jsonPath("$.list[?(@.username=='user3')].roleIds[0]")
                        .value(roleId("viewer").toString()))
                .andExpect(
                        jsonPath("$.list[?(@.username=='user2')].autoRoles[0]").doesNotExist());
    }

    @Test
    void permissionHoldersIncludeAutoAssignedActiveUsers() throws Exception {
        var user3 = userId("user3");
        source.assign(user3, roleId("approver"), "テスト");
        assertThat(holders.recipients("customer:approve", Set.of())).contains(userId("user2"), user3);
        assertThat(holders.recipients("customer:approve", Set.of(user3))).doesNotContain(user3);
        // 禁用的用户不算
        jdbc.sql("update sys.app_user set status = 'DISABLED' where id = :id")
                .param("id", user3)
                .update();
        assertThat(holders.recipients("customer:approve", Set.of())).doesNotContain(user3);
    }

    @Test
    void roleUsedBySourceCannotBeDeleted() throws Exception {
        var approver = roleId("approver");
        source.assign(userId("user3"), approver, "テスト");
        var version = roles.findById(approver).orElseThrow().getVersion();
        mvc.perform(delete("/api/system/roles/" + approver)
                        .param("version", String.valueOf(version))
                        .header(HttpHeaders.AUTHORIZATION, adminToken())
                        .header(HttpHeaders.ACCEPT_LANGUAGE, "ja"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.roleInUseBySource"));
    }
}
