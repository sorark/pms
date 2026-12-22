package com.sorark.pms;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.mock.web.MockMultipartFile;

/**
 * 給与第 2 段階：料率・源泉徴収税額表・毎月の給与計算。演示数据：料率 2026-04 から（健保 9.85%・厚年 18.3%…）、税額表 2026・2027（概算）、
 * 2026-11 の給与計算（下書き、支給日 2026-12-25）
 */
class PayrollApiTest extends ApiTestSupport {

    @Test
    void ratesAndTaxTables() throws Exception {
        var hr = login("hr", "viewer123");
        mvc.perform(get("/api/payroll/rates").header(HttpHeaders.AUTHORIZATION, hr))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].startMonth").value("2026-04"))
                .andExpect(jsonPath("$[0].pensionRate").value("18.300"));
        var body = """
                {"startMonth":"2026-04","healthRate":"9.9","careRate":"1.6","pensionRate":"18.3","childRate":"0.23",
                 "employmentRate":"0.55","monthlyHours":"160","overtimePremium":"1.25","holidayPremium":"1.35"}
                """;
        mvc.perform(json(post("/api/payroll/rates"), hr, body))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.fieldErrors.startMonth").exists());

        mvc.perform(get("/api/payroll/tax-tables").header(HttpHeaders.AUTHORIZATION, hr))
                .andExpect(jsonPath("$[*].year").value(org.hamcrest.Matchers.contains(2027, 2026)));
        var csv = """
                以上,未満,甲0,甲1,甲2,甲3,甲4,甲5,甲6,甲7,乙,甲加算率,乙加算率
                0,88000,0,0,0,0,0,0,0,0,0,,3.063
                88000,300000,1000,800,600,400,200,0,0,0,5000
                300000,,9000,8000,7000,6000,5000,4000,3000,2000,30000,20.42,40.84
                """;
        mvc.perform(multipart("/api/payroll/tax-tables/2028")
                        .file(new MockMultipartFile(
                                "file", "tax.csv", "text/csv", csv.getBytes(StandardCharsets.UTF_8)))
                        .header(HttpHeaders.AUTHORIZATION, hr))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.rowCount").value(3));
        mvc.perform(multipart("/api/payroll/tax-tables/2028")
                        .file(new MockMultipartFile(
                                "file", "tax.csv", "text/csv", "0,88000,0,0\n".getBytes(StandardCharsets.UTF_8)))
                        .header(HttpHeaders.AUTHORIZATION, hr))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.taxTableInvalid"))
                .andExpect(jsonPath("$.fieldErrors.file").exists());
        // 壊れた Excel（.xls の署名だけ）は形式エラー（.xlsx・.xls の解析は WithholdingTaxXlsxTest）
        mvc.perform(multipart("/api/payroll/tax-tables/2028")
                        .file(new MockMultipartFile("file", "01-07.xls", "application/vnd.ms-excel", new byte[] {
                            (byte) 0xD0, (byte) 0xCF, 0x11, (byte) 0xE0, (byte) 0xA1, (byte) 0xB1, 0x1A, (byte) 0xE1
                        }))
                        .header(HttpHeaders.AUTHORIZATION, hr))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.taxTableXlsxInvalid"));
    }

    @Test
    void monthlyPayrollLifecycle() throws Exception {
        var hr = login("hr", "viewer123");
        var list = body(get("/api/payroll/runs").header(HttpHeaders.AUTHORIZATION, hr));
        assertThat((Integer) JsonPath.read(list, "$.total")).isEqualTo(1);
        assertThat((String) JsonPath.read(list, "$.list[0].month")).isEqualTo("2026-11");
        assertThat((String) JsonPath.read(list, "$.list[0].payDate")).isEqualTo("2026-12-25");
        String runId = JsonPath.read(list, "$.list[0].id");

        var detail = body(get("/api/payroll/runs/" + runId).header(HttpHeaders.AUTHORIZATION, hr));
        List<String> ids = JsonPath.read(detail, "$.payslips[?(@.code == 'E0005')].id");
        var slip = body(get("/api/payroll/runs/" + runId + "/payslips/" + ids.getFirst())
                .header(HttpHeaders.AUTHORIZATION, hr));
        // 田中：2026-10 から基本給 30 万・標準報酬月額 36 万 → 健保 17,730・厚年 32,940。住民税は支給月 12 月の 12,000
        assertThat(amount(slip, "HEALTH")).isEqualByComparingTo("17730");
        assertThat(amount(slip, "PENSION")).isEqualByComparingTo("32940");
        assertThat(amount(slip, "RESIDENT_TAX")).isEqualByComparingTo("12000");
        assertThat(amount(slip, "BASE")).isEqualByComparingTo("300000");
        assertThat(amount(slip, "INCOME_TAX")).isPositive();
        var gross = new BigDecimal((String) JsonPath.read(slip, "$.gross"));
        var deductions = new BigDecimal((String) JsonPath.read(slip, "$.deductions"));
        assertThat(new BigDecimal((String) JsonPath.read(slip, "$.net")))
                .isEqualByComparingTo(gross.subtract(deductions));

        // 同じ月は 1 件、料率のない月は作れない
        mvc.perform(json(post("/api/payroll/runs"), hr, "{\"month\":\"2026-11\"}"))
                .andExpect(status().isConflict());
        mvc.perform(json(post("/api/payroll/runs"), hr, "{\"month\":\"2026-03\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.payrollRateMissing"));

        // 明細の修正（行を追加）→ 差引支給額が変わる → 再計算で自動計算に戻る
        var lines = JsonPath.parse(slip).read("$.lines", List.class);
        @SuppressWarnings("unchecked")
        var newLines = new java.util.ArrayList<Object>(lines);
        newLines.add(Map.of("kind", "deduction", "code", "OTHER", "name", "社宅費", "amount", "10000", "taxable", false));
        var payload = new com.fasterxml.jackson.databind.ObjectMapper()
                .writeValueAsString(Map.of("lines", newLines, "version", (Integer) JsonPath.read(slip, "$.version")));
        var slipUrl = "/api/payroll/runs/" + runId + "/payslips/" + ids.getFirst();
        var adjusted = body(json(put(slipUrl), hr, payload));
        assertThat((Boolean) JsonPath.read(adjusted, "$.adjusted")).isTrue();
        assertThat(new BigDecimal((String) JsonPath.read(adjusted, "$.net")))
                .isEqualByComparingTo(gross.subtract(deductions).subtract(BigDecimal.valueOf(10_000)));
        var reset = body(
                json(post(slipUrl + "/recalculate"), hr, "{\"version\":" + JsonPath.read(adjusted, "$.version") + "}"));
        assertThat((Boolean) JsonPath.read(reset, "$.adjusted")).isFalse();

        // 確定 → 変更できない → 差し戻し → 削除
        var run = body(get("/api/payroll/runs/" + runId).header(HttpHeaders.AUTHORIZATION, hr));
        int version = JsonPath.read(run, "$.run.version");
        mvc.perform(json(post("/api/payroll/runs/" + runId + "/confirm"), hr, "{\"version\":" + version + "}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.run.status").value("confirmed"))
                .andExpect(jsonPath("$.run.confirmedByName").exists());
        mvc.perform(json(
                        post("/api/payroll/runs/" + runId + "/recalculate"), hr, "{\"version\":" + (version + 1) + "}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.payrollRunConfirmed"));
        mvc.perform(json(put(slipUrl), hr, payload)).andExpect(status().isConflict());
        mvc.perform(json(post("/api/payroll/runs/" + runId + "/reopen"), hr, "{\"version\":" + (version + 1) + "}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.run.status").value("draft"));
        mvc.perform(delete("/api/payroll/runs/" + runId)
                        .param("version", String.valueOf(version + 2))
                        .header(HttpHeaders.AUTHORIZATION, hr))
                .andExpect(status().isNoContent());
        mvc.perform(get("/api/payroll/runs/" + runId).header(HttpHeaders.AUTHORIZATION, hr))
                .andExpect(status().isNotFound());
    }

    @Test
    void newRunListsEmployeesWithoutSalary() throws Exception {
        var hr = login("hr", "viewer123");
        var created = body(json(post("/api/payroll/runs"), hr, "{\"month\":\"2026-10\",\"payDate\":\"2026-11-25\"}"));
        assertThat((String) JsonPath.read(created, "$.run.payDate")).isEqualTo("2026-11-25");
        List<String> codes = JsonPath.read(created, "$.payslips[*].code");
        assertThat(codes).contains("E0005").noneMatch(c -> c.startsWith("B"));
        assertThat((List<?>) JsonPath.read(created, "$.missing")).isEmpty();
    }

    @Test
    void requiresPayrollPermission() throws Exception {
        var member = login("member", "viewer123");
        mvc.perform(get("/api/payroll/runs").header(HttpHeaders.AUTHORIZATION, member))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/payroll/rates").header(HttpHeaders.AUTHORIZATION, member))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/payroll/runs")).andExpect(status().isUnauthorized());
    }

    private static BigDecimal amount(String slip, String code) {
        List<String> values = JsonPath.read(slip, "$.lines[?(@.code == '" + code + "')].amount");
        return new BigDecimal(values.getFirst());
    }
}
