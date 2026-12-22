package com.sorark.pms;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import jakarta.persistence.EntityManager;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/**
 * 社員情報変更申請（マイページから申請 → 人事担当が承認 → 反映）。
 * 演示数据：viewer = E0005 田中 健太（申請者）、hr = E0002 佐藤 花子（人事部：employee:edit を持つ唯一の担当者）、
 * keiri = E0010 加藤 由美（財務経理部：employee:bank を持つ唯一の担当者）。いずれも権限ルールで付与。
 */
class EmployeeChangeRequestApiTest extends ApiTestSupport {

    static final String PROFILE = """
            {"name":"鈴木 健太","nameKana":"スズキ ケンタ","nameRomaji":"Kenta Suzuki","gender":"male",
             "birthDate":"1990-04-01","reason":"結婚による改姓"}""";
    static final String BANK = """
            {"bankCode":"0005","bankName":"三菱ＵＦＪ銀行","branchCode":"135","branchName":"渋谷支店",
             "accountType":"ordinary","accountNumber":"765","accountHolder":"たなか　ｹﾝﾀ"}""";

    @Autowired
    JdbcClient jdbc;

    @Autowired
    EntityManager entityManager;

    String viewer;
    String hr;
    String keiri;

    @BeforeEach
    void setUp() throws Exception {
        viewer = login("viewer", "viewer123");
        hr = login("hr", "viewer123");
        keiri = login("keiri", "viewer123");
    }

    private ResultActions send(MockHttpServletRequestBuilder request, String token, String body) throws Exception {
        return mvc.perform(request.header(HttpHeaders.AUTHORIZATION, token)
                .header(HttpHeaders.ACCEPT_LANGUAGE, "ja")
                .contentType(MediaType.APPLICATION_JSON)
                .content(body));
    }

    private String submit(String url, String token, String body) throws Exception {
        var res = send(post(url), token, body)
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getContentAsString();
        return JsonPath.read(res, "$.id");
    }

    private ResultActions act(String token, String id, String action, String comment) throws Exception {
        var body = comment == null
                ? "{\"version\":%d}".formatted(version(id))
                : "{\"version\":%d,\"comment\":\"%s\"}".formatted(version(id), comment);
        return send(post("/api/approvals/" + id + "/" + action), token, body);
    }

    private long version(String id) {
        return jdbc.sql("select version from sys.approval_request where id = :id")
                .param("id", UUID.fromString(id))
                .query(Long.class)
                .single();
    }

    private String me(String path) throws Exception {
        entityManager.flush();
        entityManager.clear();
        return mvc.perform(get("/api/me/" + path).header(HttpHeaders.AUTHORIZATION, viewer))
                .andReturn()
                .getResponse()
                .getContentAsString();
    }

    private List<String> notificationTypes(String username) {
        return jdbc.sql("""
                        select n.type from sys.notification n join sys.app_user u on u.id = n.user_id
                         where u.username = :u order by n.created_at, n.id
                        """).param("u", username).query(String.class).list();
    }

    @Test
    void profileChangeIsAppliedWhenHrApproves() throws Exception {
        var id = submit("/api/me/profile-requests", viewer, PROFILE);
        assertThat(notificationTypes("hr")).containsExactly("approval.requested");
        // 同じ社員の申請は進行中 1 件だけ
        send(post("/api/me/profile-requests"), viewer, PROFILE).andExpect(status().isConflict());
        // 承認画面：変更前後
        mvc.perform(get("/api/approvals/" + id).header(HttpHeaders.AUTHORIZATION, hr))
                .andExpect(jsonPath("$.request.summary").value("E0005 田中 健太"))
                .andExpect(jsonPath("$.snapshot.name").value("田中 健太"))
                .andExpect(jsonPath("$.payload.name").value("鈴木 健太"))
                .andExpect(jsonPath("$.payload.reason").value("結婚による改姓"))
                .andExpect(jsonPath("$.canApprove").value(true));

        act(hr, id, "approve", null).andExpect(status().isOk());
        var me = me("employee");
        assertThat(JsonPath.<String>read(me, "$.name")).isEqualTo("鈴木 健太");
        assertThat(JsonPath.<String>read(me, "$.nameKana")).isEqualTo("スズキ ケンタ");
        assertThat(JsonPath.<String>read(me, "$.birthDate")).isEqualTo("1990-04-01");
        // 登录用户的姓名也跟着变（右上角・承认记录的显示）
        assertThat(jdbc.sql("select name from sys.app_user where username = 'viewer'")
                        .query(String.class)
                        .single())
                .isEqualTo("鈴木 健太");
        assertThat(notificationTypes("viewer")).containsExactly("approval.approved");
        // 反映後は同じ内容で申請できない
        send(post("/api/me/profile-requests"), viewer, PROFILE)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.profileUnchanged"));
    }

    @Test
    void profileChangeIsRejectedWhenEmployeeChangedAfterRequest() throws Exception {
        var id = submit("/api/me/profile-requests", viewer, PROFILE);
        // 申請後に人事担当が氏名を変更した
        jdbc.sql("update employee set name = '田中 健' where code = 'E0005'").update();
        entityManager.clear();
        act(hr, id, "approve", null)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.approvalTargetChanged"));
        // 差し戻し → 最新の値を基に再申請
        act(hr, id, "return", "最新の氏名を確認してください").andExpect(status().isOk());
        send(put("/api/me/profile-requests/" + id).param("version", String.valueOf(version(id))), viewer, PROFILE)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("pending"))
                .andExpect(jsonPath("$.round").value(2));
        act(hr, id, "approve", null).andExpect(status().isOk());
        assertThat(JsonPath.<String>read(me("employee"), "$.name")).isEqualTo("鈴木 健太");
    }

    @Test
    void bankAccountChangeIsAppliedWithoutOwnerNotification() throws Exception {
        var id = submit("/api/me/bank-account-requests", viewer, BANK);
        // 承認者は経理担当（人事担当は承認できない）
        assertThat(notificationTypes("keiri")).containsExactly("approval.requested");
        assertThat(notificationTypes("hr")).isEmpty();
        mvc.perform(get("/api/approvals/" + id).header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(jsonPath("$.snapshot.accountNumber").value("1234564"))
                // 名義は変換、口座番号は 7 桁
                .andExpect(jsonPath("$.payload.accountHolder").value("タナカ ケンタ"))
                .andExpect(jsonPath("$.payload.accountNumber").value("0000765"));
        act(keiri, id, "approve", null).andExpect(status().isOk());
        var account = me("bank-account");
        assertThat(JsonPath.<String>read(account, "$.accountNumber")).isEqualTo("0000765");
        assertThat(JsonPath.<String>read(account, "$.bankName")).isEqualTo("三菱ＵＦＪ銀行");
        // 支店名はマスタの名称（申請時の「渋谷支店」ではなく）
        assertThat(JsonPath.<String>read(account, "$.branchName")).isEqualTo("渋谷");
        // 本人の申請なので「口座が変更された」通知は送らない（承認の通知だけ）
        assertThat(notificationTypes("viewer")).containsExactly("approval.approved");
    }

    @Test
    void partnersCannotRequestBankAccounts() throws Exception {
        send(post("/api/me/bank-account-requests"), login("bp", "viewer123"), BANK)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.bankAccountNotEligible"));
    }

    @Test
    void validatesBankAccountRequest() throws Exception {
        send(post("/api/me/bank-account-requests"), viewer, """
                        {"bankCode":"1","bankName":"x","branchCode":"1","branchName":"x",
                         "accountType":"ordinary","accountNumber":"12345678","accountHolder":"鈴木"}""")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.bankCode").exists())
                .andExpect(jsonPath("$.fieldErrors.branchCode").exists())
                .andExpect(jsonPath("$.fieldErrors.accountNumber").exists());
        send(post("/api/me/bank-account-requests"), viewer, BANK.replace("たなか　ｹﾝﾀ", "鈴木"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.accountHolder").exists());
        // 現在と同じ口座
        send(
                        post("/api/me/bank-account-requests"),
                        viewer,
                        BANK.replace("\"765\"", "\"1234564\"")
                                .replace("\"0005\"", "\"0001\"")
                                .replace("三菱ＵＦＪ銀行", "みずほ銀行")
                                .replace("\"135\"", "\"001\"")
                                .replace("渋谷支店", "東京営業部")
                                .replace("たなか　ｹﾝﾀ", "タナカ ケンタ"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.bankAccountUnchanged"));
        // マスタにない支店
        send(post("/api/me/bank-account-requests"), viewer, BANK.replace("\"135\"", "\"999\""))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.branchCode").exists());
        // 社員が紐付いていないユーザー
        send(post("/api/me/bank-account-requests"), login("admin", "admin123"), BANK)
                .andExpect(status().isNotFound());
    }

    @Test
    void hrOwnRequestIsApprovedByAdmin() throws Exception {
        var id = submit("/api/me/profile-requests", hr, PROFILE);
        assertThat(notificationTypes("admin")).containsExactly("approval.requested");
        mvc.perform(get("/api/approvals/" + id).header(HttpHeaders.AUTHORIZATION, hr))
                .andExpect(jsonPath("$.canApprove").value(false));
    }
}
