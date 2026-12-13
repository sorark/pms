package com.sorark.pms.worktime;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.sorark.pms.ApiTestSupport;
import com.sorark.pms.worktime.WorkTimeDtos.WorkEntryRequest;
import java.time.LocalTime;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * 作業実績（第 2 阶段）：承認済みの作業時間を請求書・仕入の稼働時間に入れる、明細に承認済み時間を返す（違えば画面で注意）、受注の作業実績。
 * 演示数据：田中（E0005）2026-11 は 143 時間で承認済み（11 月の請求書は作業時間より前に作った下書き）、山本（B0001）2026-11 は未提出。
 */
class WorkActualsApiTest extends ApiTestSupport {

    private static final YearMonth DEC = YearMonth.of(2026, 12);

    @Autowired
    JdbcClient jdbc;

    @Autowired
    WorkTimeService workTimes;

    private UUID id(String sql, String code) {
        return jdbc.sql(sql).param("code", code).query(UUID.class).single();
    }

    private UUID employee(String code) {
        return id("select id from employee where code = :code", code);
    }

    private String first(String path, String keyword, String token) throws Exception {
        var list = body(get(path).param("keyword", keyword).header(HttpHeaders.AUTHORIZATION, token));
        return JsonPath.<List<String>>read(list, "$.list[*].id").getFirst();
    }

    /** 12 月の平日 days 日分（9:00〜18:00、休憩 60 分 = 8 時間）を入力して承認済みにする */
    private void approveDecember(String code, int days) {
        var employeeId = employee(code);
        var line = workTimes.assignments(employeeId, DEC).getFirst().orderLineId();
        var entries = new ArrayList<WorkEntryRequest>();
        for (var d = DEC.atDay(1); entries.size() < days; d = d.plusDays(1)) {
            if (d.getDayOfWeek().getValue() >= 6) continue;
            entries.add(new WorkEntryRequest(
                    d, WorkCategory.ORDER, line, null, LocalTime.of(9, 0), LocalTime.of(18, 0), 60, null, null));
        }
        workTimes.saveDirectly(employeeId, DEC, entries);
        workTimes.approveDirectly(employeeId, DEC, id("select user_id from employee where code = :code", "E0003"));
    }

    @Test
    void approvedHoursAreFilledIntoInvoicesAndShownOnLines() throws Exception {
        var bucho = login("bucho", "viewer123");
        var keiri = login("keiri", "viewer123");

        // 11 月の下書き：稼働時間は未入力、SE（田中）の承認済み 143 時間を返す。PG（山本）は未承認なので null
        var november = JsonPath.<List<String>>read(
                        body(get("/api/invoices").param("month", "2026-11").header(HttpHeaders.AUTHORIZATION, keiri)),
                        "$.list[*].id")
                .getFirst();
        var invoice = body(get("/api/invoices/" + november).header(HttpHeaders.AUTHORIZATION, keiri));
        assertThat(JsonPath.<String>read(invoice, "$.lines[0].item")).isEqualTo("SE（開発支援）");
        assertThat(JsonPath.<Object>read(invoice, "$.lines[0].workHours")).isNull();
        assertThat(JsonPath.<String>read(invoice, "$.lines[0].approvedHours")).isEqualTo("143");
        assertThat(JsonPath.<Object>read(invoice, "$.lines[1].approvedHours")).isNull();

        // 12 月：田中 10 日（80 時間）を承認してから請求書を作ると、上下割の稼働時間に入り精算額も計算される
        approveDecember("E0005", 10);
        var order = first("/api/orders", "基幹システム保守・開発支援", bucho);
        var created = body(json(post("/api/invoices/generate"), bucho, """
                {"month":"2026-12","orderIds":["%s"]}""".formatted(order)));
        assertThat(JsonPath.<String>read(created, "$[0].lines[0].workHours")).isEqualTo("80");
        assertThat(JsonPath.<String>read(created, "$[0].lines[0].approvedHours"))
                .isEqualTo("80");
        // 下限 140 時間に 60 時間不足：−60 × 5,700
        assertThat(JsonPath.<String>read(created, "$[0].lines[0].settlementAmount"))
                .isEqualTo("-342000");
        assertThat(JsonPath.<Object>read(created, "$[0].lines[1].workHours")).isNull();
    }

    @Test
    void approvedHoursAreFilledIntoSupplierBills() throws Exception {
        var bucho = login("bucho", "viewer123");
        var pg = first("/api/purchase-orders", "基幹システム保守", bucho);
        approveDecember("B0001", 3);
        var bill = body(json(post("/api/supplier-bills/generate"), bucho, """
                {"purchaseOrderId":"%s","month":"2026-12"}""".formatted(pg)));
        assertThat(JsonPath.<String>read(bill, "$.lines[0].employee.code")).isEqualTo("B0001");
        assertThat(JsonPath.<String>read(bill, "$.lines[0].workHours")).isEqualTo("24");
        assertThat(JsonPath.<String>read(bill, "$.lines[0].approvedHours")).isEqualTo("24");
    }

    @Test
    void orderActualsNeedWorktimeView() throws Exception {
        var bucho = login("bucho", "viewer123");
        var order = first("/api/orders", "基幹システム保守・開発支援", bucho);
        var rows = body(
                get("/api/work-months/order-actuals").param("orderId", order).header(HttpHeaders.AUTHORIZATION, bucho));
        var list = JsonPath.<List<Map<String, Object>>>read(rows, "$");
        assertThat(list)
                .extracting(r ->
                        r.get("month") + " " + r.get("employeeCode") + " " + r.get("approved") + " " + r.get("hours"))
                .containsExactly("2026-11 B0001 false 72.00", "2026-11 E0005 true 143.00");

        // 一般社員（order:view のみ）は見られない
        mvc.perform(get("/api/work-months/order-actuals")
                        .param("orderId", order)
                        .header(HttpHeaders.AUTHORIZATION, login("member", "viewer123")))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/work-months/order-actuals").param("orderId", order))
                .andExpect(status().isUnauthorized());
        mvc.perform(get("/api/work-months/order-actuals")
                        .param("orderId", UUID.randomUUID().toString())
                        .header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(jsonPath("$.length()").value(0));
    }
}
