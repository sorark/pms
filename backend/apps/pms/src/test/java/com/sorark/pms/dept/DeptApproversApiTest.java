package com.sorark.pms.dept;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.sorark.pms.ApiTestSupport;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * 承認者は申請者の所属部署から上位へたどって決まる（経費精算で確認。作業時間・発注も同じ仕組み）。
 * 演示数据：中村（member、第一開発部）の部署には承認者がいない → 上位のシステムソリューション事業部の鈴木（bucho、事業部長）。
 * 佐藤（hr、人事部長）も承認権限を持つが、他部署なので対象外。鈴木本人の申請は上位にアカウントのある承認者がいないので、権限を持つ全員。
 */
class DeptApproversApiTest extends ApiTestSupport {

    @Autowired
    JdbcClient jdbc;

    private String submitExpense(String token, String title) throws Exception {
        var body = body(json(post("/api/expenses"), token, """
                {"version":null,"title":"%s","note":null,"files":[],"lines":[
                  {"expenseDate":"2026-12-10","category":"meeting","description":"打ち合わせ","payee":null,"amount":"1000","note":null}]}""".formatted(title)));
        String id = JsonPath.read(body, "$.id");
        return JsonPath.read(body(json(post("/api/expenses/" + id + "/approval"), token, "{\"version\":0}")), "$.id");
    }

    private List<String> approvers(String approvalId) {
        return jdbc.sql("""
                        select u.username from sys.approval_step s
                        join sys.approval_step_approver a on a.step_id = s.id
                        join sys.app_user u on u.id = a.user_id
                        where s.request_id = :id order by u.username""")
                .param("id", java.util.UUID.fromString(approvalId))
                .query(String.class)
                .list();
    }

    private List<String> requested(String approvalId) {
        return jdbc.sql("""
                        select u.username from sys.notification n join sys.app_user u on u.id = n.user_id
                        where n.type = 'approval.requested' and n.link like :link order by u.username""")
                .param("link", "%" + approvalId + "%")
                .query(String.class)
                .list();
    }

    @Test
    void theNearestApproverInTheApplicantsDeptTreeApproves() throws Exception {
        var id = submitExpense(login("member", "viewer123"), "所属部長の承認");
        assertThat(approvers(id)).containsExactly("bucho");
        assertThat(requested(id)).containsExactly("bucho");

        // 他部署の部長は承認できない
        approval(login("hr", "viewer123"), id, "approve", null)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("error.approvalNotApprover"));
        approval(login("bucho", "viewer123"), id, "approve", null).andExpect(status().isOk());
    }

    @Test
    void withoutAnApproverAboveEveryoneWithThePermissionCanApprove() throws Exception {
        var id = submitExpense(login("bucho", "viewer123"), "上位に承認者なし");
        assertThat(approvers(id)).isEmpty();
        assertThat(requested(id)).contains("hr");
        approval(login("hr", "viewer123"), id, "approve", null).andExpect(status().isOk());
    }
}
