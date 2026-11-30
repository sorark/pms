package com.sorark.sample.system;

import static org.hamcrest.Matchers.hasItem;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.sorark.sample.ApiTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/** 框架 raku-system 的用户、角色、部门、权限接口（在示例系统中做回归测试）。 */
class SystemManagementApiTest extends ApiTestSupport {

    private MockHttpServletRequestBuilder json(MockHttpServletRequestBuilder req, String token, String body) {
        return req.header(HttpHeaders.AUTHORIZATION, token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(body);
    }

    private String body(MockHttpServletRequestBuilder req) throws Exception {
        return mvc.perform(req).andReturn().getResponse().getContentAsString();
    }

    private String roleId(String token, String code) throws Exception {
        var roles = body(get("/api/system/roles").header(HttpHeaders.AUTHORIZATION, token));
        return JsonPath.<java.util.List<String>>read(roles, "$[?(@.code=='" + code + "')].id")
                .getFirst();
    }

    @Test
    void permissionTreeIsLocalizedAndIncludesBusinessPermissions() throws Exception {
        mvc.perform(get("/api/system/permissions")
                        .header(HttpHeaders.AUTHORIZATION, adminToken())
                        .header(HttpHeaders.ACCEPT_LANGUAGE, "zh-CN"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[*].label", hasItem("用户管理")))
                .andExpect(jsonPath("$[*].label", hasItem("客户管理")))
                .andExpect(jsonPath("$[0].permissions[0].label").value("查看"));
    }

    @Test
    void createdUserGetsPermissionsOfRolesImmediately() throws Exception {
        var admin = adminToken();
        var created = mvc.perform(json(
                        post("/api/system/users"),
                        admin,
                        "{\"username\":\"newbie\",\"password\":\"newbie-pass\",\"name\":\"新人\"," + "\"roleIds\":[\""
                                + roleId(admin, "viewer") + "\"],\"status\":\"active\"}"))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getContentAsString();
        String id = JsonPath.read(created, "$.id");

        var newbie = login("newbie", "newbie-pass");
        mvc.perform(get("/api/customers").header(HttpHeaders.AUTHORIZATION, newbie))
                .andExpect(status().isOk());
        mvc.perform(get("/api/system/users").header(HttpHeaders.AUTHORIZATION, newbie))
                .andExpect(status().isForbidden());

        // 改为编辑角色：同一个 token 立即拥有新权限（version 取自新建结果）
        var updated = mvc.perform(json(
                        put("/api/system/users/" + id),
                        admin,
                        "{\"name\":\"新人\",\"roleIds\":[\"" + roleId(admin, "editor") + "\"],\"status\":\"active\","
                                + "\"version\":" + JsonPath.read(created, "$.version") + "}"))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();
        mvc.perform(get("/api/system/users").header(HttpHeaders.AUTHORIZATION, newbie))
                .andExpect(status().isOk());

        // 禁用后：同一个 token 立即失效
        mvc.perform(json(
                        put("/api/system/users/" + id),
                        admin,
                        "{\"name\":\"新人\",\"roleIds\":[],\"status\":\"disabled\",\"version\":"
                                + JsonPath.read(updated, "$.version") + "}"))
                .andExpect(status().isOk());
        mvc.perform(get("/api/customers").header(HttpHeaders.AUTHORIZATION, newbie))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void listUsersFiltersByRoleAndKeyword() throws Exception {
        var admin = adminToken();
        mvc.perform(get("/api/system/users?pageSize=100").header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(jsonPath("$.total").value(12));
        mvc.perform(get("/api/system/users?roleId=" + roleId(admin, "admin")).header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.list[0].username").value("admin"));
        mvc.perform(get("/api/system/users?keyword=user1").header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(jsonPath("$.total").value(2)); // user1, user10
    }

    @Test
    void protectsSelfAndLastAdmin() throws Exception {
        var admin = adminToken();
        var me = body(get("/api/auth/me").header(HttpHeaders.AUTHORIZATION, admin));
        String adminId = JsonPath.read(me, "$.id");
        mvc.perform(delete("/api/system/users/" + adminId)
                        .param("version", "0")
                        .header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.cannotDeleteSelf"));
        int adminVersion = JsonPath.read(
                body(get("/api/system/users/" + adminId).header(HttpHeaders.AUTHORIZATION, admin)), "$.version");
        mvc.perform(json(
                        put("/api/system/users/" + adminId),
                        admin,
                        "{\"name\":\"管理员\",\"roleIds\":[],\"status\":\"active\",\"version\":" + adminVersion + "}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.lastAdmin"));
    }

    @Test
    void roleRules() throws Exception {
        var admin = adminToken();
        mvc.perform(delete("/api/system/roles/" + roleId(admin, "admin"))
                        .param("version", "0")
                        .header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.roleBuiltIn"));
        mvc.perform(json(
                        post("/api/system/roles"),
                        admin,
                        "{\"code\":\"auditor\",\"name\":\"审计\",\"permissions\":[\"no:such\"]}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.permissionUnknown"));
        mvc.perform(json(post("/api/system/roles"), admin, "{\"code\":\"viewer\",\"name\":\"重复\",\"permissions\":[]}"))
                .andExpect(status().isConflict());
        mvc.perform(json(
                        post("/api/system/roles"),
                        admin,
                        "{\"code\":\"auditor\",\"name\":\"审计\",\"permissions\":[\"system:user:view\"]}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.builtIn").value(false));
    }

    @Test
    void deptTreeRules() throws Exception {
        var admin = adminToken();
        var depts = body(get("/api/system/depts").header(HttpHeaders.AUTHORIZATION, admin));
        String head = JsonPath.<java.util.List<String>>read(depts, "$[?(@.name=='总部')].id")
                .getFirst();
        String dev = JsonPath.<java.util.List<String>>read(depts, "$[?(@.name=='研发部')].id")
                .getFirst();
        int headVersion = JsonPath.<java.util.List<Integer>>read(depts, "$[?(@.name=='总部')].version")
                .getFirst();

        var created = body(
                json(post("/api/system/depts"), admin, "{\"parentId\":\"" + dev + "\",\"name\":\"前端组\",\"sort\":1}"));
        String team = JsonPath.read(created, "$.id");

        // 不能移动到自己的下级
        mvc.perform(json(
                        put("/api/system/depts/" + dev),
                        admin,
                        "{\"parentId\":\"" + team + "\",\"name\":\"研发部\",\"sort\":1,\"version\":0}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.deptParentInvalid"));
        mvc.perform(delete("/api/system/depts/" + head)
                        .param("version", String.valueOf(headVersion))
                        .header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.deptHasChildren"));
        mvc.perform(delete("/api/system/depts/" + team).param("version", "0").header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(status().isNoContent());
    }

    @Test
    void viewerCannotManageSystem() throws Exception {
        var viewer = login("viewer", "viewer123");
        mvc.perform(get("/api/system/users").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/system/roles").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(status().isForbidden());
    }

    @Test
    void staleVersionIsRejectedWithConflict() throws Exception {
        var admin = adminToken();
        var depts = body(get("/api/system/depts").header(HttpHeaders.AUTHORIZATION, admin));
        String sales = JsonPath.<java.util.List<String>>read(depts, "$[?(@.name=='销售部')].id")
                .getFirst();
        String head = JsonPath.<java.util.List<String>>read(depts, "$[?(@.name=='总部')].id")
                .getFirst();
        var update = "{\"parentId\":\"" + head + "\",\"name\":\"%s\",\"sort\":2,\"version\":%d}";

        // A、B 都读到 version 0；A 先保存成功（version 变为 1）
        mvc.perform(json(put("/api/system/depts/" + sales), admin, update.formatted("销售一部", 0)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.version").value(1));
        // B 用旧的 version 0 保存：409，提示已被他人修改，A 的修改不会被覆盖
        mvc.perform(json(put("/api/system/depts/" + sales), admin, update.formatted("销售二部", 0))
                        .header(HttpHeaders.ACCEPT_LANGUAGE, "zh-CN"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.optimisticLock"))
                .andExpect(jsonPath("$.message").value("该数据已被他人修改，你的修改未保存。请重新打开后再编辑"));
        // 缺少 version：400
        mvc.perform(json(
                        put("/api/system/depts/" + sales),
                        admin,
                        "{\"parentId\":\"" + head + "\",\"name\":\"x\",\"sort\":2}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.versionRequired"));
    }

    @Test
    void loginDoesNotBumpUserVersion() throws Exception {
        var admin = adminToken();
        var list = body(get("/api/system/users?keyword=user5").header(HttpHeaders.AUTHORIZATION, admin));
        String id = JsonPath.read(list, "$.list[0].id");
        int before = JsonPath.read(list, "$.list[0].version");
        login("user5", "viewer123"); // 更新最后登录时间
        mvc.perform(get("/api/system/users/" + id).header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(jsonPath("$.version").value(before));
    }
}
