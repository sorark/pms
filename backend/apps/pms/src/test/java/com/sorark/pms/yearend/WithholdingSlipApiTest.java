package com.sorark.pms.yearend;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.sorark.pms.ApiTestSupport;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.simple.JdbcClient;

/** 源泉徴収票（受給者交付用）の PDF：年末調整した社員・しなかった社員、本人と人事の権限、まとめて出力 */
class WithholdingSlipApiTest extends ApiTestSupport {

    @Autowired
    JdbcClient jdbc;

    private record Pdf(String text, int pages, String disposition) {}

    private Pdf pdf(String url, String token, Object... params) throws Exception {
        var req = get(url).header(HttpHeaders.AUTHORIZATION, token);
        for (int i = 0; i < params.length; i += 2) req = req.param((String) params[i], String.valueOf(params[i + 1]));
        var res = mvc.perform(req).andExpect(status().isOk()).andReturn().getResponse();
        assertThat(res.getContentType()).isEqualTo("application/pdf");
        try (var doc = Loader.loadPDF(res.getContentAsByteArray())) {
            return new Pdf(
                    new PDFTextStripper().getText(doc),
                    doc.getNumberOfPages(),
                    res.getHeader(HttpHeaders.CONTENT_DISPOSITION));
        }
    }

    private String employeeId(String code) {
        return jdbc.sql("select id from employee where code = :code")
                .param("code", code)
                .query(String.class)
                .single();
    }

    @Test
    void slipsAfterTheDecemberPayroll() throws Exception {
        var viewer = login("viewer", "viewer123");
        var hr = login("hr", "viewer123");
        var me = employeeId("E0005");
        // 申告（配偶者・子）を確定して 12 月支給の給与を計算し直す
        var saved = body(json(put("/api/year-end/employees/" + me).param("year", "2026"), viewer, """
                {"version":null,"lifeNewGeneral":"80000","prevPayment":"2000000","prevSocialInsurance":"300000",
                 "prevTax":"40000","prevCompany":"株式会社前職",
                 "dependents":[{"name":"中村 健","nameKana":"ナカムラ ケン","relation":"spouse",
                   "birthDate":"1990-04-01","income":"0"},
                  {"name":"中村 陽","relation":"child","birthDate":"2010-06-15","income":"0"}]}"""));
        var approval = body(json(
                post("/api/year-end/employees/" + me + "/approval").param("year", "2026"),
                viewer,
                "{\"version\":%d}".formatted((Integer) JsonPath.read(saved, "$.version"))));
        approval(hr, JsonPath.read(approval, "$.id"), "approve", null).andExpect(status().isOk());
        var runs = body(get("/api/payroll/runs").header(HttpHeaders.AUTHORIZATION, hr));
        String runId = JsonPath.read(runs, "$.list[0].id");
        var detail = body(
                json(post("/api/payroll/runs/" + runId + "/recalculate"), hr, "{\"version\":%d}".formatted((Integer)
                                JsonPath.read(runs, "$.list[0].version"))));
        var view =
                body(get("/api/year-end/employees/" + me).param("year", "2026").header(HttpHeaders.AUTHORIZATION, hr));
        String annualTax = JsonPath.read(view, "$.result.annualTax");
        String salary = JsonPath.read(view, "$.result.salary");
        assertThat((Boolean) JsonPath.read(view, "$.withholdingSlip")).isTrue();

        // 人事：給与計算の確定前は「未確定」
        var draft = pdf("/api/year-end/employees/" + me + "/withholding-slip", hr, "year", 2026);
        assertThat(draft.text())
                .contains("令和8年分", "給与所得の源泉徴収票", "田中", "中村 健", "中村 陽", "未確定")
                .contains(String.format("%,d", Long.parseLong(annualTax)))
                .contains(String.format("%,d", Long.parseLong(salary)))
                .contains("前職分 株式会社前職", "租税特別措置法第41条の15の5第1項適用");
        assertThat(draft.disposition()).contains("filename*=UTF-8''");

        // 本人：確定前は出せない
        mvc.perform(get("/api/year-end/mine").param("year", "2026").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(jsonPath("$.withholdingSlip").value(false));
        mvc.perform(get("/api/year-end/employees/" + me + "/withholding-slip")
                        .param("year", "2026")
                        .header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.withholdingSlipNotReady"));
        // 他人の源泉徴収票は見られない
        mvc.perform(get("/api/year-end/employees/" + me + "/withholding-slip")
                        .param("year", "2026")
                        .header(HttpHeaders.AUTHORIZATION, login("member", "viewer123")))
                .andExpect(status().isForbidden());

        // 確定後：本人が見られる、透かしなし
        mvc.perform(json(post("/api/payroll/runs/" + runId + "/confirm"), hr, "{\"version\":%d}".formatted((Integer)
                                JsonPath.read(detail, "$.run.version"))))
                .andExpect(status().isOk());
        mvc.perform(get("/api/year-end/mine").param("year", "2026").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(jsonPath("$.withholdingSlip").value(true));
        var mine = pdf("/api/year-end/employees/" + me + "/withholding-slip", viewer, "year", 2026);
        assertThat(mine.text()).contains("田中").doesNotContain("未確定");

        // まとめて：支給日が 2026 年の給与明細のある社員 1 人 1 ページ
        int paid = jdbc.sql("""
                        select count(distinct s.employee_id) from payslip s join payroll_run r on r.id = s.run_id
                        where s.deleted_at is null and r.deleted_at is null
                          and extract(year from r.pay_date) = 2026""").query(Integer.class).single();
        var all = pdf("/api/year-end/withholding-slips", hr, "year", 2026);
        assertThat(all.pages()).isEqualTo(paid).isGreaterThan(1);
        mvc.perform(get("/api/year-end/withholding-slips")
                        .param("year", "2026")
                        .header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(status().isForbidden());
    }

    @Test
    void withoutYearEndAdjustmentOnlyPaymentAndTax() throws Exception {
        var hr = login("hr", "viewer123");
        // 申告のない社員：支払金額・源泉徴収税額は記載、所得控除の額の合計額などは空欄
        var slip = pdf("/api/year-end/employees/" + employeeId("E0008") + "/withholding-slip", hr, "year", 2026);
        assertThat(slip.text()).contains("給与所得の源泉徴収票").doesNotContain("租税特別措置法");
        // 給与明細のない年は 404
        mvc.perform(get("/api/year-end/employees/" + employeeId("E0008") + "/withholding-slip")
                        .param("year", "2025")
                        .header(HttpHeaders.AUTHORIZATION, hr))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("error.withholdingSlipNoPay"));
    }
}
