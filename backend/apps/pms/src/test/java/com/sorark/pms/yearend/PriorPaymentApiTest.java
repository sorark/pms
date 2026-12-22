package com.sorark.pms.yearend;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.sorark.pms.ApiTestSupport;
import java.math.BigDecimal;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * 導入前の給与支払実績：人事の登録・検査・権限と、年末調整（12 月支給の精算）への反映。
 * 演示数据：田中（E0005、viewer）はシステムでは 2026-11 勤務分（支給日 2026-12-25）だけ給与計算がある。
 */
class PriorPaymentApiTest extends ApiTestSupport {

    @Autowired
    JdbcClient jdbc;

    private String employeeId(String code) {
        return jdbc.sql("select id from employee where code = :code")
                .param("code", code)
                .query(String.class)
                .single();
    }

    private static String payment(String date, String taxable, String social, String tax, Object version) {
        return """
                {"payDate":"%s","taxable":"%s","socialInsurance":"%s","incomeTax":"%s","note":null,"version":%s}""".formatted(date, taxable, social, tax, version);
    }

    @Test
    void hrRegistersPaymentsBeforeIntroduction() throws Exception {
        var hr = login("hr", "viewer123");
        var url = "/api/employees/" + employeeId("E0005") + "/prior-payments";
        mvc.perform(get(url).param("year", "2026").header(HttpHeaders.AUTHORIZATION, hr))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.list.length()").value(0))
                .andExpect(jsonPath("$.taxable").value("0"));

        var created = body(json(post(url), hr, payment("2026-10-23", "300000", "45000", "7000", null)));
        String id = JsonPath.read(created, "$.id");
        mvc.perform(json(post(url), hr, payment("2026-09-25", "300000", "45000", "7000", null)))
                .andExpect(status().isCreated());
        mvc.perform(get(url).param("year", "2026").header(HttpHeaders.AUTHORIZATION, hr))
                .andExpect(jsonPath("$.list.length()").value(2))
                .andExpect(jsonPath("$.list[0].payDate").value("2026-09-25"))
                .andExpect(jsonPath("$.taxable").value("600000"))
                .andExpect(jsonPath("$.socialInsurance").value("90000"))
                .andExpect(jsonPath("$.incomeTax").value("14000"));
        mvc.perform(get(url).param("year", "2025").header(HttpHeaders.AUTHORIZATION, hr))
                .andExpect(jsonPath("$.list.length()").value(0));

        // 同じ支給日は 1 件、システムで計算した支給月（2026-12）とは重ねられない、円に小数はない
        mvc.perform(json(post(url), hr, payment("2026-10-23", "1", "0", "0", null)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.fieldErrors.payDate").exists());
        mvc.perform(json(post(url), hr, payment("2026-12-10", "1", "0", "0", null)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.priorPaymentOverlap"));
        mvc.perform(json(post(url), hr, payment("2026-08-25", "1.5", "0", "0", null)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.taxable").exists());
        // BP は対象外、参照には payroll:view、登録には payroll:edit
        mvc.perform(json(
                        post("/api/employees/" + employeeId("B0001") + "/prior-payments"),
                        hr,
                        payment("2026-08-25", "1", "0", "0", null)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.salaryNotEligible"));
        mvc.perform(get(url).param("year", "2026").header(HttpHeaders.AUTHORIZATION, login("viewer", "viewer123")))
                .andExpect(status().isForbidden());

        // 修正・削除（版の検査）
        mvc.perform(json(put(url + "/" + id), hr, payment("2026-10-23", "310000", "45000", "7000", 0)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.taxable").value("310000"));
        mvc.perform(delete(url + "/" + id).param("version", "0").header(HttpHeaders.AUTHORIZATION, hr))
                .andExpect(status().isConflict());
        mvc.perform(delete(url + "/" + id).param("version", "1").header(HttpHeaders.AUTHORIZATION, hr))
                .andExpect(status().isNoContent());
    }

    /** 12 月支給の精算で、年の給与・社会保険料・徴収税額に導入前の実績を加える。後から実績を変えると「再計算が必要」 */
    @Test
    void yearEndSettlementIncludesPriorPayments() throws Exception {
        var viewer = login("viewer", "viewer123");
        var hr = login("hr", "viewer123");
        var me = employeeId("E0005");
        var url = "/api/employees/" + me + "/prior-payments";
        for (var month : List.of("01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11"))
            mvc.perform(json(post(url), hr, payment("2026-" + month + "-25", "300000", "45000", "6000", null)))
                    .andExpect(status().isCreated());

        var saved = body(json(put("/api/year-end/employees/" + me).param("year", "2026"), viewer, """
                {"version":null,"dependents":[]}"""));
        String id = JsonPath.read(saved, "$.id");
        var approval = body(json(
                post("/api/year-end/employees/" + me + "/approval").param("year", "2026"),
                viewer,
                "{\"version\":%d}".formatted((Integer) JsonPath.read(saved, "$.version"))));
        approval(hr, JsonPath.read(approval, "$.id"), "approve", null).andExpect(status().isOk());

        var runs = body(get("/api/payroll/runs").header(HttpHeaders.AUTHORIZATION, hr));
        String runId = JsonPath.read(runs, "$.list[0].id");
        int runVersion = JsonPath.read(runs, "$.list[0].version");
        var detail = body(json(
                post("/api/payroll/runs/" + runId + "/recalculate"), hr, "{\"version\":%d}".formatted(runVersion)));
        List<String> slipIds = JsonPath.read(detail, "$.payslips[?(@.code == 'E0005')].id");
        var slip = body(get("/api/payroll/runs/" + runId + "/payslips/" + slipIds.getFirst())
                .header(HttpHeaders.AUTHORIZATION, hr));
        var taxable = new BigDecimal((String) JsonPath.read(slip, "$.taxable"));

        var result = body(get("/api/year-end/" + id).header(HttpHeaders.AUTHORIZATION, hr));
        // 年の給与 = 12 月支給分 + 導入前 300,000 × 11
        assertThat(new BigDecimal((String) JsonPath.read(result, "$.result.salary")))
                .isEqualByComparingTo(taxable.add(BigDecimal.valueOf(3_300_000)));
        var withheld = new BigDecimal((String) JsonPath.read(result, "$.result.withheldTax"));
        List<String> slipTax = JsonPath.read(slip, "$.lines[?(@.code == 'INCOME_TAX')].amount");
        assertThat(withheld).isEqualByComparingTo(new BigDecimal(slipTax.getFirst()).add(BigDecimal.valueOf(66_000)));
        assertThat((Boolean) JsonPath.read(result, "$.result.stale")).isFalse();

        // 計算後に実績を変えると再計算が必要
        var list = body(get(url).param("year", "2026").header(HttpHeaders.AUTHORIZATION, hr));
        String first = JsonPath.read(list, "$.list[0].id");
        mvc.perform(json(put(url + "/" + first), hr, payment("2026-01-25", "310000", "45000", "6000", 0)))
                .andExpect(status().isOk());
        mvc.perform(get("/api/year-end/" + id).header(HttpHeaders.AUTHORIZATION, hr))
                .andExpect(jsonPath("$.result.stale").value(true));
    }
}
