package com.sorark.sample.customer;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.sorark.sample.ApiTestSupport;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/** 客户的联系人（表单中的明细行）：保存顺序、整体替换、按行的校验错误、修改历史。 */
class CustomerContactApiTest extends ApiTestSupport {

    private static String customer(String contacts, String version) {
        return """
                {"name":"联系人测试","email":"contact-test@example.com","level":"key","status":"active",
                 "contacts":%s,"version":%s}""".formatted(contacts, version);
    }

    private MockHttpServletRequestBuilder json(MockHttpServletRequestBuilder req, String token, String body) {
        return req.header(HttpHeaders.AUTHORIZATION, token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(body);
    }

    @Test
    void savesContactsInOrderAndReplacesThem() throws Exception {
        var token = adminToken();
        var created = mvc.perform(json(post("/api/customers"), token, customer("""
                                [{"name":" 山田 ","title":"部长","phone":"","email":null},
                                 {"name":"佐藤","title":null,"phone":"090-1111-2222","email":"sato@example.com"}]""", "null")))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.contacts", hasSize(2)))
                // 去掉前后空白，空字符串存为 null
                .andExpect(jsonPath("$.contacts[0].name").value("山田"))
                .andExpect(jsonPath("$.contacts[0].phone").isEmpty())
                .andExpect(jsonPath("$.contacts[1].email").value("sato@example.com"))
                .andReturn()
                .getResponse()
                .getContentAsString();
        String id = JsonPath.read(created, "$.id");

        // 调换顺序、删除一人、追加一人
        mvc.perform(json(put("/api/customers/" + id), token, customer("""
                                [{"name":"佐藤","title":null,"phone":"090-1111-2222","email":"sato@example.com"},
                                 {"name":"鈴木","title":"课长","phone":null,"email":null}]""", "0")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.version").value(1))
                .andExpect(r -> assertThat(
                                JsonPath.<List<String>>read(r.getResponse().getContentAsString(), "$.contacts[*].name"))
                        .as(r.getResponse().getContentAsString())
                        .containsExactly("佐藤", "鈴木"));
        mvc.perform(get("/api/customers?keyword=contact-test").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(r -> assertThat(JsonPath.<List<String>>read(
                                r.getResponse().getContentAsString(), "$.list[0].contacts[*].name"))
                        .containsExactly("佐藤", "鈴木"));

        // 修改历史中有联系人的变化
        var history = mvc.perform(get("/api/system/audit-changes?entityType=customer&entityId=" + id)
                        .header(HttpHeaders.AUTHORIZATION, token))
                .andReturn()
                .getResponse()
                .getContentAsString();
        assertThat(JsonPath.<List<String>>read(history, "$[*].changes[*].field"))
                .contains("contacts");

        // 省略 contacts 时为没有联系人
        mvc.perform(json(put("/api/customers/" + id), token, """
                        {"name":"联系人测试","email":"contact-test@example.com","level":"key","status":"active",
                         "version":1}"""))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.contacts", hasSize(0)));
    }

    @Test
    void errorsPointToTheRow() throws Exception {
        var token = adminToken();
        // Bean Validation：字段名为 contacts[1].email
        mvc.perform(json(
                        post("/api/customers"),
                        token,
                        customer("[{\"name\":\"山田\"},{\"name\":\"佐藤\",\"email\":\"bad\"}]", "null")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors['contacts[1].email']").exists())
                .andExpect(jsonPath("$.fieldErrors['contacts[0].email']").doesNotExist());
        // 业务规则：同名的联系人显示在重复的那一行
        mvc.perform(json(
                        post("/api/customers"),
                        token,
                        customer("[{\"name\":\"山田\"},{\"name\":\"佐藤\"},{\"name\":\"山田\"}]", "null")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.contactDuplicate"))
                .andExpect(jsonPath("$.fieldErrors['contacts[2].name']").exists());
        mvc.perform(get("/api/customers?keyword=contact-test").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(jsonPath("$.total").value(0));
    }
}
