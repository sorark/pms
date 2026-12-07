package com.sorark.pms;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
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
import org.springframework.jdbc.core.simple.JdbcClient;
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

    @Autowired
    private JdbcClient jdbc;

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

    /**
     * 取引先の請求書と受注をすべて削除する（受注・請求書がある取引先は削除できないため、取引先の削除を試すテストの準備）。
     * 確定した請求書は画面からは削除できないので、テスト用に表から直接消す（テスト終了時に回滚）
     */
    protected void deleteOrdersOf(String partnerId) throws Exception {
        var id = java.util.UUID.fromString(partnerId);
        jdbc.sql("delete from payment_allocation where payment_id in (select id from payment where partner_id = :id)")
                .param("id", id)
                .update();
        jdbc.sql("delete from payment where partner_id = :id").param("id", id).update();
        jdbc.sql("delete from invoice_line where invoice_id in (select id from invoice where partner_id = :id)")
                .param("id", id)
                .update();
        jdbc.sql("delete from invoice where partner_id = :id").param("id", id).update();
        var admin = adminToken();
        var list = body(get("/api/orders")
                .param("partnerId", partnerId)
                .param("pageSize", "100")
                .header(HttpHeaders.AUTHORIZATION, admin));
        List<String> ids = JsonPath.read(list, "$.list[*].id");
        List<Integer> versions = JsonPath.read(list, "$.list[*].version");
        for (int i = 0; i < ids.size(); i++)
            mvc.perform(delete("/api/orders/" + ids.get(i))
                            .param("version", String.valueOf(versions.get(i)))
                            .header(HttpHeaders.AUTHORIZATION, admin))
                    .andExpect(status().isNoContent());
    }

    /** 新建的用户没有密码：管理员生成设置密码链接，以本人身份用链接设置密码（之后可以登录） */
    protected void setPasswordByLink(String userId, String password) throws Exception {
        var link = mvc.perform(post("/api/system/users/" + userId + "/password-link")
                        .header(HttpHeaders.AUTHORIZATION, adminToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"delivery\":\"link\"}"))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();
        String url = JsonPath.read(link, "$.url");
        var token = url.substring(url.indexOf("token=") + "token=".length());
        mvc.perform(post("/api/auth/password-link")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"token\":\"%s\",\"password\":\"%s\"}".formatted(token, password)))
                .andExpect(status().isNoContent());
    }
}
