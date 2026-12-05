package com.sorark.pms;

import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;

/** 部署（树形）与役職。 */
class OrganizationApiTest extends ApiTestSupport {

    @Test
    void deptTreeRules() throws Exception {
        var admin = adminToken();
        mvc.perform(get("/api/depts").header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(12)))
                .andExpect(jsonPath("$[0].code").value("HQ"));
        var hq = idOf("/api/depts", "HQ", admin);
        var dev = idOf("/api/depts", "SS", admin);

        var created = body(json(
                post("/api/depts"),
                admin,
                "{\"parentId\":\"" + dev + "\",\"code\":\"SS3\",\"name\":\"第三開発部\",\"sort\":3}"));
        String team = JsonPath.read(created, "$.id");

        // 编码重复（不区分大小写）：显示在编码下
        mvc.perform(json(post("/api/depts"), admin, "{\"code\":\"ss3\",\"name\":\"x\",\"sort\":0}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.fieldErrors.code").value("该编码已被使用"));
        // 不能移动到自己的下级
        mvc.perform(json(
                        put("/api/depts/" + dev),
                        admin,
                        "{\"parentId\":\"" + team
                                + "\",\"code\":\"SS\",\"name\":\"システムソリューション事業部\",\"sort\":1,\"version\":0}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.parentId").value("不能把部门移动到自己或下级部门下"));
        // 有下级、有社員的部署不能删除
        mvc.perform(delete("/api/depts/" + hq).param("version", "0").header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.deptHasChildren"));
        var dev1 = idOf("/api/depts", "SS1", admin);
        mvc.perform(delete("/api/depts/" + dev1).param("version", "0").header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.deptHasEmployees"));
        // 删除后编码可以再次使用
        mvc.perform(delete("/api/depts/" + team).param("version", "0").header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(status().isNoContent());
        mvc.perform(json(post("/api/depts"), admin, "{\"code\":\"SS3\",\"name\":\"第三開発部\",\"sort\":3}"))
                .andExpect(status().isCreated());
    }

    @Test
    void deptStaleVersionIsRejected() throws Exception {
        var admin = adminToken();
        var sales = idOf("/api/depts", "BD", admin);
        var update = "{\"code\":\"BD\",\"name\":\"%s\",\"sort\":9,\"version\":%d}";
        mvc.perform(json(put("/api/depts/" + sales), admin, update.formatted("事業推進本部", 0)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.version").value(1))
                .andExpect(jsonPath("$.parentId").isEmpty());
        mvc.perform(json(put("/api/depts/" + sales), admin, update.formatted("事業推進部", 0)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.optimisticLock"));
        mvc.perform(delete("/api/depts/" + sales).param("version", "0").header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.optimisticLock"));
    }

    @Test
    void positionCrudAndInUse() throws Exception {
        var admin = adminToken();
        mvc.perform(get("/api/positions").header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(jsonPath(
                        "$[*].name",
                        org.hamcrest.Matchers.contains("代表取締役社長", "取締役", "本部長", "事業部長", "部長", "課長", "主任", "一般")));

        var created = body(json(post("/api/positions"), admin, "{\"code\":\"P05\",\"name\":\"会長\",\"sort\":5}"));
        String id = JsonPath.read(created, "$.id");
        mvc.perform(get("/api/positions").header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(jsonPath("$[0].name").value("会長"));
        mvc.perform(json(
                        put("/api/positions/" + id),
                        admin,
                        "{\"code\":\"P05\",\"name\":\"相談役\",\"sort\":5,\"version\":0}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("相談役"));
        mvc.perform(json(post("/api/positions"), admin, "{\"code\":\"P 1\",\"name\":\"\",\"sort\":-1}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.code").value("只能包含字母、数字、_ 和 -"))
                .andExpect(jsonPath("$.fieldErrors.name").exists())
                .andExpect(jsonPath("$.fieldErrors.sort").exists());

        // 已分配给社員的役職不能删除
        var used = idOf("/api/positions", "P10", admin);
        mvc.perform(delete("/api/positions/" + used).param("version", "0").header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.positionInUse"));
        mvc.perform(delete("/api/positions/" + id).param("version", "1").header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(status().isNoContent());
    }

    @Test
    void listIsForLoggedInUsersButEditNeedsPermission() throws Exception {
        mvc.perform(get("/api/depts")).andExpect(status().isUnauthorized());
        var viewer = login("viewer", "viewer123");
        mvc.perform(get("/api/depts").header(HttpHeaders.AUTHORIZATION, viewer)).andExpect(status().isOk());
        mvc.perform(get("/api/positions").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(status().isOk());
        mvc.perform(json(post("/api/depts"), viewer, "{\"code\":\"X\",\"name\":\"x\",\"sort\":0}"))
                .andExpect(status().isForbidden());
        mvc.perform(json(post("/api/positions"), viewer, "{\"code\":\"X\",\"name\":\"x\",\"sort\":0}"))
                .andExpect(status().isForbidden());
    }
}
