package com.sorark.sample.system;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.sorark.sample.ApiTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.test.context.TestPropertySource;

/** 用户选项接口的权限可配置：框架默认（system:user:view）时，没有该权限的用户不能调用。 */
@TestPropertySource(properties = "raku.system.user-options-permission=system:user:view")
class UserOptionsPermissionApiTest extends ApiTestSupport {

    @Test
    void requiresConfiguredPermission() throws Exception {
        mvc.perform(get("/api/system/users/options").header(HttpHeaders.AUTHORIZATION, login("viewer", "viewer123")))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/system/users/options").header(HttpHeaders.AUTHORIZATION, adminToken()))
                .andExpect(status().isOk());
    }
}
