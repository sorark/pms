package com.sorark.pms.worktime;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.sorark.pms.ApiTestSupport;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.mock.web.MockMultipartFile;

/**
 * 作業時間：本人（BP を含む）の入力・提出、承認者の承認・差し戻し、代理入力、一覧と権限。
 * 演示数据：田中（E0005、viewer）は 2026-11 承認済み、山本（B0001、bp）は 2026-11 前半だけ入力した未提出。
 */
class WorkTimeApiTest extends ApiTestSupport {

    private static final String DEC = "2026-12";

    @org.springframework.beans.factory.annotation.Autowired
    org.springframework.jdbc.core.simple.JdbcClient jdbc;

    private String employeeId(String code) {
        return jdbc.sql("select id from employee where code = :code")
                .param("code", code)
                .query(String.class)
                .single();
    }

    /** 自分の作業表（12 月）を読み、最初の担当受注明細と version を返す */
    private String[] mine(String token) throws Exception {
        var body = body(get("/api/work-months/mine").param("month", DEC).header(HttpHeaders.AUTHORIZATION, token));
        return new String[] {
            JsonPath.read(body, "$.assignments[0].orderLineId"), String.valueOf((int) JsonPath.read(body, "$.version"))
        };
    }

    private static String entry(String date, String line, String start, String end, int breakMinutes) {
        return """
                {"date":"%s","category":"%s","orderLineId":%s,"startTime":"%s","endTime":"%s","breakMinutes":%d,"note":null}""".formatted(
                        date,
                        line == null ? "internal" : "order",
                        line == null ? "null" : "\"" + line + "\"",
                        start,
                        end,
                        breakMinutes);
    }

    private org.springframework.test.web.servlet.ResultActions save(
            String token, String employeeId, Object version, String... entries) throws Exception {
        return mvc.perform(json(
                put("/api/work-months/employees/" + employeeId).param("month", DEC),
                token,
                "{\"version\":%s,\"entries\":[%s]}".formatted(version, String.join(",", entries))));
    }

    @Test
    void theEmployeeEntersHoursForAssignedOrderLines() throws Exception {
        var viewer = login("viewer", "viewer123");
        var me = employeeId("E0005");
        mvc.perform(get("/api/work-months/mine").param("month", DEC).header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").doesNotExist())
                .andExpect(jsonPath("$.status").value("open"))
                .andExpect(jsonPath("$.editable").value(true))
                .andExpect(jsonPath("$.totalHours").value("0.00"))
                .andExpect(jsonPath("$.assignments.length()").value(1))
                .andExpect(jsonPath("$.assignments[0].item").value("SE（開発支援）"));
        var line = mine(viewer)[0];

        // 一日に複数行（案件 + 社内作業）、日付・開始時刻の順に並べ替え、作業時間は終了 − 開始 − 休憩
        save(
                        viewer,
                        me,
                        "null",
                        entry("2026-12-02", line, "09:00", "18:00", 60),
                        entry("2026-12-01", line, "09:00", "12:00", 0),
                        entry("2026-12-01", null, "13:00", "17:45", 15))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalHours").value("15.50"))
                .andExpect(jsonPath("$.days").value(2))
                .andExpect(jsonPath("$.entries[0].date").value("2026-12-01"))
                .andExpect(jsonPath("$.entries[0].hours").value("3.00"))
                .andExpect(jsonPath("$.entries[0].orderNumber").isString())
                .andExpect(jsonPath("$.entries[1].category").value("internal"))
                .andExpect(jsonPath("$.entries[1].hours").value("4.50"))
                .andExpect(jsonPath("$.entries[2].hours").value("8.00"))
                .andExpect(jsonPath("$.version").value(1));

        // 検査：15 分単位・終了 > 開始・休憩・対象月・担当していない明細・時間の重なり（行の項目に表示）
        record Case(String entry, String field, String code) {}
        var bpLine = mine(login("bp", "viewer123"))[0];
        for (var c : List.of(
                new Case(
                        entry("2026-12-03", line, "09:10", "18:00", 60),
                        "entries[0].startTime",
                        "error.worktimeQuarter"),
                new Case(
                        entry("2026-12-03", line, "18:00", "09:00", 0),
                        "entries[0].endTime",
                        "error.worktimeTimeOrder"),
                new Case(
                        entry("2026-12-03", line, "09:00", "10:00", 60),
                        "entries[0].breakMinutes",
                        "error.worktimeBreak"),
                new Case(
                        entry("2026-11-30", line, "09:00", "18:00", 60),
                        "entries[0].date",
                        "error.worktimeDateOutOfMonth"),
                new Case(
                        entry("2026-12-03", bpLine, "09:00", "18:00", 60),
                        "entries[0].orderLineId",
                        "error.worktimeOrderLine")))
            save(viewer, me, 1, c.entry())
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value(c.code()))
                    .andExpect(jsonPath("$.fieldErrors['" + c.field() + "']").isString());
        save(
                        viewer,
                        me,
                        1,
                        entry("2026-12-03", line, "09:00", "18:00", 60),
                        entry("2026-12-03", null, "17:00", "19:00", 0))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.worktimeOverlap"))
                .andExpect(jsonPath("$.fieldErrors['entries[1].startTime']").isString());
        // 古い version は 409
        save(viewer, me, 0, entry("2026-12-03", line, "09:00", "18:00", 60))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.optimisticLock"));

        // BP も自分の作業表を入力できる
        var bp = login("bp", "viewer123");
        save(bp, employeeId("B0001"), "null", entry("2026-12-01", bpLine, "10:00", "19:00", 60))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalHours").value("8.00"));
    }

    @Test
    void emptyMonthCannotBeSubmittedAndReportsAreAttached() throws Exception {
        // 中村（E0008、member）は演示数据の受注「販売管理システム追加開発」の担当
        var member = login("member", "viewer123");
        var me = employeeId("E0008");
        mvc.perform(get("/api/work-months/mine").param("month", DEC).header(HttpHeaders.AUTHORIZATION, member))
                .andExpect(jsonPath("$.assignments.length()").value(1))
                .andExpect(jsonPath("$.assignments[0].item").value("SE（追加開発）"))
                .andExpect(jsonPath("$.files.length()").value(0));
        var line = mine(member)[0];

        // 何も入力していない月・明細のない作業表は提出できない
        var submit = post("/api/work-months/employees/" + me + "/approval").param("month", DEC);
        mvc.perform(json(submit, member, "{\"version\":null}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.worktimeEmpty"));
        int version = JsonPath.read(
                save(member, me, "null")
                        .andExpect(status().isOk())
                        .andReturn()
                        .getResponse()
                        .getContentAsString(),
                "$.version");
        mvc.perform(json(submit, member, "{\"version\":" + version + "}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.worktimeEmpty"));

        // 作業報告書を添付して保存（存在しないファイルは 400）
        var file = JsonPath.<String>read(
                mvc.perform(multipart("/api/files")
                                .file(new MockMultipartFile(
                                        "file", "report.pdf", "application/pdf", "%PDF-1.4".getBytes()))
                                .header(HttpHeaders.AUTHORIZATION, member))
                        .andExpect(status().isCreated())
                        .andReturn()
                        .getResponse()
                        .getContentAsString(),
                "$.id");
        var entries = entry("2026-12-01", line, "09:00", "18:00", 60);
        mvc.perform(json(
                        put("/api/work-months/employees/" + me).param("month", DEC),
                        member,
                        "{\"version\":%d,\"entries\":[%s],\"files\":[\"%s\"]}"
                                .formatted(version, entries, java.util.UUID.randomUUID())))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.files").isString());
        mvc.perform(json(
                        put("/api/work-months/employees/" + me).param("month", DEC),
                        member,
                        "{\"version\":%d,\"entries\":[%s],\"files\":[\"%s\"]}".formatted(version, entries, file)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.files[0].id").value(file))
                .andExpect(jsonPath("$.files[0].name").value("report.pdf"));
        // 添付を省略して保存すると添付なし
        save(member, me, version + 1, entries)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.files.length()").value(0));
        mvc.perform(json(submit, member, "{\"version\":" + (version + 2) + "}")).andExpect(status().isCreated());
    }

    @Test
    void submittedHoursAreApprovedReturnedAndReopened() throws Exception {
        var viewer = login("viewer", "viewer123");
        var bucho = login("bucho", "viewer123");
        var me = employeeId("E0005");
        var line = mine(viewer)[0];
        save(viewer, me, "null", entry("2026-12-01", line, "09:00", "18:00", 60))
                .andExpect(status().isOk());

        // 提出 → 承認中は入力できない
        var approvalId = JsonPath.<String>read(
                body(json(
                        post("/api/work-months/employees/" + me + "/approval").param("month", DEC),
                        viewer,
                        "{\"version\":1}")),
                "$.id");
        mvc.perform(get("/api/work-months/mine").param("month", DEC).header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(jsonPath("$.status").value("pending"))
                .andExpect(jsonPath("$.approval.id").value(approvalId))
                .andExpect(jsonPath("$.editable").value(false));
        save(viewer, me, 1, entry("2026-12-02", line, "09:00", "18:00", 60))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.worktimePending"));

        // 差し戻し → 修正して再提出
        approval(bucho, approvalId, "return", "12/1 の時間を確認してください").andExpect(status().isOk());
        mvc.perform(get("/api/work-months/mine").param("month", DEC).header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(jsonPath("$.status").value("returned"))
                .andExpect(jsonPath("$.editable").value(true));
        save(viewer, me, 1, entry("2026-12-01", line, "09:00", "17:30", 60)).andExpect(status().isOk());
        var detail = body(get("/api/approvals/" + approvalId).header(HttpHeaders.AUTHORIZATION, viewer));
        int approvalVersion = JsonPath.read(detail, "$.request.version");
        mvc.perform(json(
                        put("/api/work-months/approvals/" + approvalId),
                        viewer,
                        "{\"version\":%d}".formatted(approvalVersion)))
                .andExpect(status().isOk());

        // 承認 → 承認済みは変更できない
        approval(bucho, approvalId, "approve", null).andExpect(status().isOk());
        var month = body(
                get("/api/work-months/employees/" + me).param("month", DEC).header(HttpHeaders.AUTHORIZATION, bucho));
        assertThat((String) JsonPath.read(month, "$.status")).isEqualTo("approved");
        assertThat((String) JsonPath.read(month, "$.approvedByName")).isEqualTo("鈴木 一郎");
        assertThat((Boolean) JsonPath.read(month, "$.reopenable")).isTrue();
        save(viewer, me, 2, entry("2026-12-02", line, "09:00", "18:00", 60))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.worktimeApproved"));

        // 承認者が差し戻すと再び入力でき、本人に通知
        String id = JsonPath.read(month, "$.id");
        int version = JsonPath.read(month, "$.version");
        mvc.perform(json(
                        post("/api/work-months/" + id + "/reopen"),
                        viewer,
                        "{\"version\":%d,\"reason\":\"x\"}".formatted(version)))
                .andExpect(status().isForbidden());
        mvc.perform(json(
                        post("/api/work-months/" + id + "/reopen"),
                        bucho,
                        "{\"version\":%d,\"reason\":\"客先の確認時間と違います\"}".formatted(version)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("open"));
        mvc.perform(get("/api/notifications").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(jsonPath("$.list[*].title")
                        .value(org.hamcrest.Matchers.hasItem(org.hamcrest.Matchers.containsString("客先の確認時間と違います"))));
    }

    @Test
    void othersNeedPermissions() throws Exception {
        var member = login("member", "viewer123");
        var bp = login("bp", "viewer123");
        var bucho = login("bucho", "viewer123");
        var tanaka = employeeId("E0005");
        var yamamoto = employeeId("B0001");

        // 権限のない人は他人の作業表・一覧を見られず、入力もできない
        for (var token : List.of(member, bp)) {
            mvc.perform(get("/api/work-months/employees/" + tanaka)
                            .param("month", "2026-11")
                            .header(HttpHeaders.AUTHORIZATION, token))
                    .andExpect(status().isForbidden());
            mvc.perform(get("/api/work-months").header(HttpHeaders.AUTHORIZATION, token))
                    .andExpect(status().isForbidden());
            save(token, tanaka, "null").andExpect(status().isForbidden());
        }
        // 社員が紐付いていないユーザー
        mvc.perform(get("/api/work-months/mine").header(HttpHeaders.AUTHORIZATION, adminToken()))
                .andExpect(status().isNotFound());

        // 一覧（11 月）：在籍社員ごと、作業表のない社員は未提出
        var list = body(get("/api/work-months")
                .param("month", "2026-11")
                .param("pageSize", "100")
                .header(HttpHeaders.AUTHORIZATION, bucho));
        assertThat(JsonPath.<List<String>>read(list, "$.list[?(@.employeeCode=='E0005')].status"))
                .containsExactly("approved");
        assertThat(JsonPath.<List<Integer>>read(list, "$.list[?(@.employeeCode=='E0005')].days"))
                .containsExactly(21);
        assertThat(JsonPath.<List<String>>read(list, "$.list[?(@.employeeCode=='B0001')].status"))
                .containsExactly("open");
        mvc.perform(get("/api/work-months")
                        .param("month", "2026-11")
                        .param("status", "approved")
                        .header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.list[0].employeeCode").value("E0005"))
                .andExpect(jsonPath("$.list[0].totalHours").value("168.00"));
        mvc.perform(get("/api/work-months").param("month", "2026/11").header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(status().isBadRequest());

        // 代理入力（worktime:edit）：BP の作業表を事業部が入力
        var current = body(get("/api/work-months/employees/" + yamamoto)
                .param("month", "2026-11")
                .header(HttpHeaders.AUTHORIZATION, bucho));
        assertThat((Boolean) JsonPath.read(current, "$.editable")).isTrue();
        String line = JsonPath.read(current, "$.assignments[0].orderLineId");
        int version = JsonPath.read(current, "$.version");
        mvc.perform(json(
                        put("/api/work-months/employees/" + yamamoto).param("month", "2026-11"),
                        bucho,
                        "{\"version\":%d,\"entries\":[%s]}"
                                .formatted(version, entry("2026-11-16", line, "09:00", "18:00", 60))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalHours").value("8.00"))
                .andExpect(jsonPath("$.updatedByName").value("鈴木 一郎"));
    }
}
