package com.sorark.pms;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;

/**
 * 受注の承認（見込み → 申請 → 承認で受注）、受注後に承認の対象の内容を変えると見込みに戻る規則、差し戻し・再申請。
 * 申請は事業部長（bucho）、承認は管理者（申請者本人は承認できない）。
 */
class OrderApprovalApiTest extends ApiTestSupport {

    private static String today() {
        return LocalDate.now(ZoneId.of("Asia/Tokyo")).toString();
    }

    private String partnerId(String token) throws Exception {
        var list = body(get("/api/partners/options").param("keyword", "さくら").header(HttpHeaders.AUTHORIZATION, token));
        return JsonPath.<List<String>>read(list, "$[*].id").getFirst();
    }

    private String projectId(String token) throws Exception {
        return JsonPath.<List<String>>read(
                        body(get("/api/projects").param("keyword", "さくら").header(HttpHeaders.AUTHORIZATION, token)),
                        "$.list[*].id")
                .getFirst();
    }

    /** 受注の JSON。extra は追加する項目（version など） */
    private String request(String token, String status, String unitPrice, String extra) throws Exception {
        return """
                {"projectId":"%s","partnerId":"%s","title":"承認テスト","contractType":"quasi_mandate","status":"%s",
                 "startDate":"2027-01-01","endDate":"2027-03-31","deptId":"%s","ownerId":"%s",
                 "lines":[{"item":"SE","unit":"month","unitPrice":"%s","quantity":"3","settlement":"none"}]%s}""".formatted(
                        projectId(token),
                        partnerId(token),
                        status,
                        idOf("/api/depts", "SS1", token),
                        idOf("/api/employees/options?keyword=E0003", "E0003", token),
                        unitPrice,
                        extra);
    }

    private String update(String token, String id, String status, String unitPrice, String extra) throws Exception {
        int version =
                JsonPath.read(body(get("/api/orders/" + id).header(HttpHeaders.AUTHORIZATION, token)), "$.version");
        return body(json(
                put("/api/orders/" + id), token, request(token, status, unitPrice, ",\"version\":" + version + extra)));
    }

    private String submit(String token, String id) throws Exception {
        int version =
                JsonPath.read(body(get("/api/orders/" + id).header(HttpHeaders.AUTHORIZATION, token)), "$.version");
        var res = body(json(post("/api/orders/" + id + "/approval"), token, "{\"version\":" + version + "}"));
        return JsonPath.read(res, "$.id");
    }

    @Test
    void approvalMakesItOrdered() throws Exception {
        var bucho = login("bucho", "viewer123");
        var admin = adminToken();

        // 受注・完了では登録できない（見込みで登録して承認申請）
        mvc.perform(json(
                        post("/api/orders"),
                        bucho,
                        request(bucho, "ordered", "800000", ",\"orderDate\":\"2026-12-01\"")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.status").exists());
        var created = body(json(post("/api/orders"), bucho, request(bucho, "prospect", "800000", "")));
        String id = JsonPath.read(created, "$.id");
        assertThat(JsonPath.<Object>read(created, "$.approval")).isNull();
        // 見込みから受注には直接できない
        mvc.perform(json(
                        put("/api/orders/" + id),
                        bucho,
                        request(bucho, "ordered", "800000", ",\"orderDate\":\"2026-12-01\",\"version\":0")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.orderNeedsApproval"));

        var approvalId = submit(bucho, id);
        mvc.perform(get("/api/orders/" + id).header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(jsonPath("$.approval.id").value(approvalId))
                .andExpect(jsonPath("$.approval.status").value("pending"));
        mvc.perform(get("/api/approvals/" + approvalId).header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(jsonPath("$.request.type").value("sales.order"));
        // 承認中は変更・削除できない
        mvc.perform(json(put("/api/orders/" + id), bucho, request(bucho, "prospect", "800000", ",\"version\":0")))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.orderInApproval"));
        mvc.perform(delete("/api/orders/" + id).param("version", "0").header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.orderInApproval"));
        // 申請者本人は承認できない
        approval(bucho, approvalId, "approve", null).andExpect(status().isForbidden());

        approval(admin, approvalId, "approve", null).andExpect(status().isOk());
        var ordered = body(get("/api/orders/" + id).header(HttpHeaders.AUTHORIZATION, bucho));
        assertThat(JsonPath.<String>read(ordered, "$.status")).isEqualTo("ordered");
        // 受注日が空なら承認日
        assertThat(JsonPath.<String>read(ordered, "$.orderDate")).isEqualTo(today());
        assertThat(JsonPath.<Object>read(ordered, "$.approval")).isNull();
        // 受注になった受注は申請できない
        mvc.perform(json(
                        post("/api/orders/" + id + "/approval"),
                        bucho,
                        "{\"version\":" + JsonPath.<Integer>read(ordered, "$.version") + "}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.orderNotProspect"));
    }

    @Test
    void changingContentAfterApprovalReturnsToProspect() throws Exception {
        var bucho = login("bucho", "viewer123");
        String id = JsonPath.read(
                body(json(
                        post("/api/orders"),
                        bucho,
                        request(bucho, "prospect", "800000", ",\"orderDate\":\"2026-12-10\""))),
                "$.id");
        approval(adminToken(), submit(bucho, id), "approve", null).andExpect(status().isOk());
        // 入力した受注日はそのまま
        mvc.perform(get("/api/orders/" + id).header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(jsonPath("$.orderDate").value("2026-12-10"));

        // 受注・完了は受注日が必須
        int version =
                JsonPath.read(body(get("/api/orders/" + id).header(HttpHeaders.AUTHORIZATION, bucho)), "$.version");
        mvc.perform(json(
                        put("/api/orders/" + id),
                        bucho,
                        request(bucho, "ordered", "800000", ",\"version\":" + version)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.orderDate").exists());

        // 備考・完了は承認不要
        var noted = update(bucho, id, "ordered", "800000", ",\"orderDate\":\"2026-12-10\",\"note\":\"注文書受領\"");
        assertThat(JsonPath.<String>read(noted, "$.status")).isEqualTo("ordered");
        var completed = update(bucho, id, "completed", "800000", ",\"orderDate\":\"2026-12-10\"");
        assertThat(JsonPath.<String>read(completed, "$.status")).isEqualTo("completed");
        var reopened = update(bucho, id, "ordered", "800000", ",\"orderDate\":\"2026-12-10\"");
        assertThat(JsonPath.<String>read(reopened, "$.status")).isEqualTo("ordered");

        // 単価（金額・明細）を変えると見込みに戻る。受注日は残す
        var changed = update(bucho, id, "ordered", "850000", ",\"orderDate\":\"2026-12-10\"");
        assertThat(JsonPath.<String>read(changed, "$.status")).isEqualTo("prospect");
        assertThat(JsonPath.<String>read(changed, "$.orderDate")).isEqualTo("2026-12-10");
        assertThat(JsonPath.<String>read(changed, "$.amount")).isEqualTo("2550000");

        // 差し戻し → 修正 → 再申請 → 承認
        var approvalId = submit(bucho, id);
        approval(adminToken(), approvalId, "return", "単価を確認してください").andExpect(status().isOk());
        mvc.perform(get("/api/orders/" + id).header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(jsonPath("$.approval.status").value("returned"));
        var fixed = update(bucho, id, "prospect", "820000", ",\"orderDate\":\"2026-12-10\"");
        assertThat(JsonPath.<String>read(fixed, "$.status")).isEqualTo("prospect");
        var detail = body(get("/api/approvals/" + approvalId).header(HttpHeaders.AUTHORIZATION, bucho));
        int approvalVersion = JsonPath.read(detail, "$.request.version");
        mvc.perform(json(put("/api/orders/approvals/" + approvalId), bucho, "{\"version\":" + approvalVersion + "}"))
                .andExpect(status().isOk());
        approval(adminToken(), approvalId, "approve", null).andExpect(status().isOk());
        mvc.perform(get("/api/orders/" + id).header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(jsonPath("$.status").value("ordered"))
                .andExpect(jsonPath("$.amount").value("2460000"));

        // 失注・取消は承認不要
        var lost = update(bucho, id, "lost", "820000", ",\"orderDate\":\"2026-12-10\"");
        assertThat(JsonPath.<String>read(lost, "$.status")).isEqualTo("lost");
    }
}
