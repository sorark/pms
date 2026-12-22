package com.sorark.pms;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * 給与第 1 段階：給与マスタ（履歴）・住民税・給与一覧。演示数据：田中（E0005）は 2026-04 から基本給 28 万 + 通勤手当 1.5 万 + 固定残業代 4
 * 万（200 時間まで）、2026-10 から基本給 30 万。住民税 2026 年度 6 月 12,800・7 月以降 12,000
 */
class SalaryApiTest extends ApiTestSupport {

    @Autowired
    JdbcClient jdbc;

    private String employeeId(String code) {
        return jdbc.sql("select id::text from employee where code = :c")
                .param("c", code)
                .query(String.class)
                .single();
    }

    private static final String BODY = """
            {"startMonth":"%s","baseSalary":"%s","allowances":[{"name":"通勤手当","amount":"15000","taxable":false,"overtimeBase":false}],
             "includedHours":%s,"fixedOvertimePay":%s,"socialInsurance":true,"healthStandard":"380000","pensionStandard":"380000",
             "employmentInsurance":true,"taxColumn":"ko","dependents":1%s}
            """;

    @Test
    void salaryHistoryAndValidation() throws Exception {
        var hr = login("hr", "viewer123");
        var tanaka = employeeId("E0005");
        var url = "/api/employees/" + tanaka + "/salaries";
        mvc.perform(get(url).header(HttpHeaders.AUTHORIZATION, hr))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].startMonth").value("2026-10"))
                .andExpect(jsonPath("$[0].baseSalary").value("300000"))
                .andExpect(jsonPath("$[0].monthlyTotal").value("355000"))
                .andExpect(jsonPath("$[1].endMonth").value("2026-09"))
                .andExpect(jsonPath("$[1].allowanceTotal").value("15000"))
                .andExpect(jsonPath("$[1].includedHours").value("200.00"))
                .andExpect(jsonPath("$[1].fixedOvertimePay").value("40000"))
                .andExpect(jsonPath("$[1].allowances[0].taxable").value(false))
                .andExpect(jsonPath("$[1].taxColumn").value("ko"));

        // 同じ月は 1 つ、固定残業は時間と金額の両方、社会保険加入なら標準報酬月額が必須
        mvc.perform(json(post(url), hr, BODY.formatted("2026-10", "310000", "200", "\"40000\"", "")))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.fieldErrors.startMonth").exists());
        mvc.perform(json(post(url), hr, BODY.formatted("2027-04", "310000", "200", "null", "")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.fixedOvertimePay").exists());
        // 管理監督者には固定残業を設定できない
        mvc.perform(json(
                        post(url), hr, BODY.formatted("2027-04", "310000", "200", "\"40000\"", ",\"managerial\":true")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.managerialFixedOvertime"))
                .andExpect(jsonPath("$.fieldErrors.fixedOvertimePay").exists());
        mvc.perform(json(
                        post(url),
                        hr,
                        BODY.formatted("2027-04", "310000", "null", "null", "")
                                .replace("\"healthStandard\":\"380000\"", "\"healthStandard\":null")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.healthStandard").exists());
        mvc.perform(json(
                        post(url),
                        hr,
                        BODY.formatted("2027-04", "310000", "null", "null", "").replace("\"15000\"", "\"15000.5\"")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors['allowances[0].amount']").exists());

        var created = body(json(post(url), hr, BODY.formatted("2027-04", "310000", "null", "null", "")));
        String id = JsonPath.read(created, "$.id");
        mvc.perform(get(url).header(HttpHeaders.AUTHORIZATION, hr))
                .andExpect(jsonPath("$.length()").value(3))
                .andExpect(jsonPath("$[0].fixedOvertimePay").doesNotExist())
                .andExpect(jsonPath("$[1].endMonth").value("2027-03"));
        mvc.perform(json(
                        put(url + "/" + id), hr, BODY.formatted("2027-05", "320000", "null", "null", ",\"version\":0")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.startMonth").value("2027-05"))
                .andExpect(jsonPath("$.monthlyTotal").value("335000"))
                .andExpect(jsonPath("$.version").value(1));
        mvc.perform(delete(url + "/" + id).param("version", "0").header(HttpHeaders.AUTHORIZATION, hr))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.optimisticLock"));
        mvc.perform(delete(url + "/" + id).param("version", "1").header(HttpHeaders.AUTHORIZATION, hr))
                .andExpect(status().isNoContent());

        // BP・個人事業主は給与なし
        mvc.perform(json(
                        post("/api/employees/" + employeeId("B0001") + "/salaries"),
                        hr,
                        BODY.formatted("2027-04", "310000", "null", "null", "")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.salaryNotEligible"));
    }

    @Test
    void residentTaxAndOverview() throws Exception {
        var hr = login("hr", "viewer123");
        var tanaka = employeeId("E0005");
        var url = "/api/employees/" + tanaka + "/resident-taxes";
        mvc.perform(get(url).header(HttpHeaders.AUTHORIZATION, hr))
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].fiscalYear").value(2026))
                .andExpect(jsonPath("$[0].annualAmount").value("144800"));
        mvc.perform(json(post(url), hr, "{\"fiscalYear\":2026,\"juneAmount\":\"1000\",\"monthlyAmount\":\"1000\"}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.fieldErrors.fiscalYear").exists());
        mvc.perform(json(post(url), hr, "{\"fiscalYear\":2027,\"juneAmount\":\"13300\",\"monthlyAmount\":\"13000\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.annualAmount").value("156300"));

        // 一覧：その月に適用される設定と住民税（6 月は 6 月分）
        mvc.perform(get("/api/salaries")
                        .param("month", "2026-06")
                        .param("keyword", "E0005")
                        .header(HttpHeaders.AUTHORIZATION, hr))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.list[0].baseSalary").value("280000"))
                .andExpect(jsonPath("$.list[0].monthlyTotal").value("335000"))
                .andExpect(jsonPath("$.list[0].residentTax").value("12800"));
        mvc.perform(get("/api/salaries")
                        .param("month", "2026-11")
                        .param("keyword", "E0005")
                        .header(HttpHeaders.AUTHORIZATION, hr))
                .andExpect(jsonPath("$.list[0].baseSalary").value("300000"))
                .andExpect(jsonPath("$.list[0].residentTax").value("12000"));
        // 設定前の月は金額なし（2026-03 は 2025 年度で住民税も未登録）、BP は一覧に出ない
        mvc.perform(get("/api/salaries")
                        .param("month", "2026-03")
                        .param("keyword", "E0005")
                        .header(HttpHeaders.AUTHORIZATION, hr))
                .andExpect(jsonPath("$.list[0].salaryId").doesNotExist())
                .andExpect(jsonPath("$.list[0].residentTax").doesNotExist());
        mvc.perform(get("/api/salaries").param("keyword", "B0001").header(HttpHeaders.AUTHORIZATION, hr))
                .andExpect(jsonPath("$.total").value(0));
    }

    @Test
    void requiresPayrollPermission() throws Exception {
        var member = login("member", "viewer123");
        var tanaka = employeeId("E0005");
        mvc.perform(get("/api/salaries").header(HttpHeaders.AUTHORIZATION, member))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/employees/" + tanaka + "/salaries").header(HttpHeaders.AUTHORIZATION, member))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/employees/" + tanaka + "/resident-taxes").header(HttpHeaders.AUTHORIZATION, member))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/salaries")).andExpect(status().isUnauthorized());
    }
}
