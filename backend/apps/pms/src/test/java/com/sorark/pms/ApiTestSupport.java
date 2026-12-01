package com.sorark.pms;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import java.util.List;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;

/** 集成测试基类：真实 PostgreSQL（Testcontainers）+ 演示数据，每个测试结束后回滚。 */
@SpringBootTest(properties = {"raku.system.file.local-dir=target/test-files", "raku.system.job.enabled=false"})
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@Transactional
public abstract class ApiTestSupport {

    @Autowired
    protected MockMvc mvc;

    protected String login(String username, String password) throws Exception {
        var body = mvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"%s\",\"password\":\"%s\"}".formatted(username, password)))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();
        return "Bearer " + JsonPath.read(body, "$.token");
    }

    protected String adminToken() throws Exception {
        return login("admin", "admin123");
    }

    /** 带登录 token、中文、JSON 请求体 */
    protected MockHttpServletRequestBuilder json(MockHttpServletRequestBuilder request, String token, String body) {
        return request.header(HttpHeaders.AUTHORIZATION, token)
                .header(HttpHeaders.ACCEPT_LANGUAGE, "zh-CN")
                .contentType(MediaType.APPLICATION_JSON)
                .content(body);
    }

    protected String body(MockHttpServletRequestBuilder request) throws Exception {
        return mvc.perform(request).andReturn().getResponse().getContentAsString();
    }

    /** 列表中按编码取 ID（部署、役職） */
    protected String idOf(String url, String code, String token) throws Exception {
        var list = body(get(url).header(HttpHeaders.AUTHORIZATION, token));
        return JsonPath.<List<String>>read(list, "$[?(@.code=='" + code + "')].id")
                .getFirst();
    }
}
