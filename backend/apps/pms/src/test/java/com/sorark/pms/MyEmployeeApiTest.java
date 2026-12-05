package com.sorark.pms;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.ResultActions;

/** マイページ：演示数据 viewer = E0005 田中 健太（閲覧者）、hr = E0002 佐藤 花子（人事担当）、admin は社員なし。 */
class MyEmployeeApiTest extends ApiTestSupport {

    @Autowired
    JdbcClient jdbc;

    private ResultActions putContact(String token, String body) throws Exception {
        return mvc.perform(put("/api/me/employee/contact")
                .header(HttpHeaders.AUTHORIZATION, token)
                .header(HttpHeaders.ACCEPT_LANGUAGE, "ja")
                .contentType(MediaType.APPLICATION_JSON)
                .content(body));
    }

    private long version(String token) throws Exception {
        var body = mvc.perform(get("/api/me/employee").header(HttpHeaders.AUTHORIZATION, token))
                .andReturn()
                .getResponse()
                .getContentAsString();
        return ((Number) JsonPath.read(body, "$.version")).longValue();
    }

    private List<String> notifications(String username) {
        return jdbc.sql("""
                        select n.type || ' ' || coalesce(n.link, '') from sys.notification n
                          join sys.app_user u on u.id = n.user_id where u.username = :u
                        """).param("u", username).query(String.class).list();
    }

    @Test
    void showsOwnEmployeeWithoutInternalFields() throws Exception {
        var viewer = login("viewer", "viewer123");
        mvc.perform(get("/api/me/employee").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value("E0005"))
                .andExpect(jsonPath("$.name").value("田中 健太"))
                .andExpect(jsonPath("$.deptName").isNotEmpty())
                .andExpect(jsonPath("$.note").doesNotExist())
                .andExpect(jsonPath("$.userId").doesNotExist());
        // 振込口座は参照のみ（employee:bank がなくても自分の口座は見られる）
        mvc.perform(get("/api/me/bank-account").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accountNumber").value("1234564"));

        // 社員が紐付いていないユーザー
        mvc.perform(get("/api/me/employee")
                        .header(HttpHeaders.AUTHORIZATION, adminToken())
                        .header(HttpHeaders.ACCEPT_LANGUAGE, "ja"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("error.myEmployeeNotFound"));
    }

    @Test
    void updatesContactAndNotifiesHr() throws Exception {
        var viewer = login("viewer", "viewer123");
        var v = version(viewer);
        putContact(viewer, """
                        {"phone":"03-1234-5678","postalCode":"1000001","address":"東京都千代田区千代田1-1",
                         "nearestStation":"東京","version":%d}""".formatted(v))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.phone").value("03-1234-5678"))
                .andExpect(jsonPath("$.postalCode").value("100-0001"))
                .andExpect(jsonPath("$.nearestStation").value("東京"))
                .andExpect(jsonPath("$.version").value(v + 1));
        var id = JsonPath.read(
                mvc.perform(get("/api/me/employee").header(HttpHeaders.AUTHORIZATION, viewer))
                        .andReturn()
                        .getResponse()
                        .getContentAsString(),
                "$.id");
        // 人事担当（employee:edit）に通知。管理者は担当者がいるので通知しない
        assertThat(notifications("hr")).containsExactly("employee.contactChanged /employees/" + id);
        assertThat(notifications("admin")).isEmpty();

        // 古いバージョン
        putContact(viewer, "{\"phone\":\"03-0000-0000\",\"version\":%d}".formatted(v))
                .andExpect(status().isConflict());
        // 変更なしは通知しない
        putContact(viewer, """
                        {"phone":"03-1234-5678","postalCode":"100-0001","address":"東京都千代田区千代田1-1",
                         "nearestStation":"東京","version":%d}""".formatted(v + 1)).andExpect(status().isOk());
        assertThat(notifications("hr")).hasSize(1);
        // 入力チェック
        putContact(viewer, "{\"phone\":\"abc\",\"postalCode\":\"12\",\"version\":%d}".formatted(v + 1))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.phone").exists())
                .andExpect(jsonPath("$.fieldErrors.postalCode").exists());
    }

    @Test
    void hrChangingOwnContactNotifiesAdminWhenNoOtherHr() throws Exception {
        var hr = login("hr", "viewer123");
        putContact(hr, "{\"phone\":\"03-9999-9999\",\"version\":%d}".formatted(version(hr)))
                .andExpect(status().isOk());
        assertThat(notifications("hr")).isEmpty();
        assertThat(notifications("admin")).hasSize(1);
    }
}
