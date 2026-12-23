package com.sorark.pms.yearend;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasItem;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.sorark.pms.ApiTestSupport;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.ResultActions;

/**
 * 年末調整の申告：本人の入力・提出、人事（hr）の承認・差し戻し、代理入力、前年の扶養親族の引き継ぎ、検査と権限。
 * 演示数据：中村（member）・田中（E0005、viewer）は正社員、山本（bp）は BP
 */
class YearEndApiTest extends ApiTestSupport {

    @Autowired
    JdbcClient jdbc;

    private String employeeId(String code) {
        return jdbc.sql("select id from employee where code = :code")
                .param("code", code)
                .query(String.class)
                .single();
    }

    private String myEmployeeId(String username) {
        return jdbc.sql("""
                        select e.id from employee e join sys.app_user u on u.id = e.user_id
                        where u.username = :username""").param("username", username).query(String.class).single();
    }

    private static final String SPOUSE = """
            {"name":"中村 健","nameKana":"ナカムラ ケン","relation":"spouse","birthDate":"1990-04-01","income":"0"}""";
    private static final String CHILD = """
            {"name":"中村 陽","relation":"child","birthDate":"2010-06-15","income":"0","disability":"general"}""";

    private ResultActions save(String token, String employeeId, int year, Object version, String extra, String... deps)
            throws Exception {
        return mvc.perform(json(
                put("/api/year-end/employees/" + employeeId).param("year", String.valueOf(year)),
                token,
                "{\"version\":%s,%s\"dependents\":[%s]}".formatted(version, extra, String.join(",", deps))));
    }

    @Test
    void theEmployeeDeclaresAndHrConfirms() throws Exception {
        var member = login("member", "viewer123");
        var hr = login("hr", "viewer123");
        var me = myEmployeeId("member");

        mvc.perform(get("/api/year-end/mine").param("year", "2026").header(HttpHeaders.AUTHORIZATION, member))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").doesNotExist())
                .andExpect(jsonPath("$.status").value("open"))
                .andExpect(jsonPath("$.currency").value("JPY"))
                .andExpect(jsonPath("$.lifeNewGeneral").value("0"))
                .andExpect(jsonPath("$.dependents.length()").value(0));
        // 保存前は提出できない
        mvc.perform(json(post("/api/year-end/employees/" + me + "/approval").param("year", "2026"), member, "{}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.yearEndNotSaved"));

        var saved = body(
                json(put("/api/year-end/employees/" + me).param("year", "2026"), member, """
                {"version":null,"lifeNewGeneral":"80000","earthquake":"30000","prevCompany":" 前職株式会社 ",
                 "prevPayment":"1200000","prevTax":"25000","dependents":[%s,%s]}""".formatted(SPOUSE, CHILD)));
        assertThat((String) JsonPath.read(saved, "$.lifeNewGeneral")).isEqualTo("80000");
        assertThat((String) JsonPath.read(saved, "$.prevCompany")).isEqualTo("前職株式会社");
        assertThat(JsonPath.<List<String>>read(saved, "$.dependents[*].relation"))
                .containsExactly("spouse", "child");
        assertThat((Boolean) JsonPath.read(saved, "$.dependents[0].livingTogether"))
                .isTrue();
        assertThat((String) JsonPath.read(saved, "$.dependents[1].disability")).isEqualTo("general");
        int version = JsonPath.read(saved, "$.version");
        String id = JsonPath.read(saved, "$.id");

        // 提出 → 承認中は変更できない
        var approval = body(json(
                post("/api/year-end/employees/" + me + "/approval").param("year", "2026"),
                member,
                "{\"version\":%d}".formatted(version)));
        String approvalId = JsonPath.read(approval, "$.id");
        mvc.perform(get("/api/year-end/mine").param("year", "2026").header(HttpHeaders.AUTHORIZATION, member))
                .andExpect(jsonPath("$.status").value("pending"))
                .andExpect(jsonPath("$.approval.id").value(approvalId))
                .andExpect(jsonPath("$.editable").value(false));
        save(member, me, 2026, version, "", SPOUSE)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.yearEndPending"));

        // 人事が承認すると確定、変更できない
        approval(hr, approvalId, "approve", null).andExpect(status().isOk());
        var confirmed = body(get("/api/year-end/" + id).header(HttpHeaders.AUTHORIZATION, member));
        assertThat((String) JsonPath.read(confirmed, "$.status")).isEqualTo("confirmed");
        assertThat((Boolean) JsonPath.read(confirmed, "$.reopenable")).isFalse();
        assertThat((String) JsonPath.read(confirmed, "$.confirmedByName")).isNotBlank();
        int confirmedVersion = JsonPath.read(confirmed, "$.version");
        save(member, me, 2026, confirmedVersion, "", SPOUSE)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.yearEndConfirmed"));

        // 一覧（人事）
        mvc.perform(get("/api/year-end")
                        .param("year", "2026")
                        .param("status", "confirmed")
                        .header(HttpHeaders.AUTHORIZATION, hr))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.list[0].employeeId").value(me))
                .andExpect(jsonPath("$.list[0].dependents").value(2));

        // 人事が差し戻すと入力中に戻り、本人に理由を通知
        mvc.perform(json(
                        post("/api/year-end/" + id + "/reopen"),
                        hr,
                        "{\"version\":%d,\"reason\":\"生命保険料の証明書を添付してください\"}".formatted(confirmedVersion)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("open"));
        mvc.perform(get("/api/notifications").header(HttpHeaders.AUTHORIZATION, member))
                .andExpect(jsonPath("$.list[*].title").value(hasItem(containsString("生命保険料の証明書"))));

        // 翌年はまだ申告がなければ前年の配偶者・扶養親族を引き継ぐ
        mvc.perform(get("/api/year-end/mine").param("year", "2027").header(HttpHeaders.AUTHORIZATION, member))
                .andExpect(jsonPath("$.id").doesNotExist())
                .andExpect(jsonPath("$.previousCopied").value(true))
                .andExpect(jsonPath("$.dependents.length()").value(2))
                .andExpect(jsonPath("$.lifeNewGeneral").value("0"));
    }

    @Test
    void validation() throws Exception {
        var member = login("member", "viewer123");
        var me = myEmployeeId("member");
        // 配偶者は 1 人だけ
        save(member, me, 2026, "null", "", SPOUSE, SPOUSE)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors['dependents[1].relation']").exists());
        // 円なので小数は不可
        save(member, me, 2026, "null", "\"lifeNewGeneral\":\"100.5\",")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.lifeNewGeneral").exists());
        // 氏名は必須、生年月日は未来不可
        save(member, me, 2026, "null", "", "{\"name\":\"\",\"relation\":\"child\",\"birthDate\":\"2020-01-01\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors['dependents[0].name']").exists());
        save(member, me, 2026, "null", "", "{\"name\":\"未来\",\"relation\":\"child\",\"birthDate\":\"2999-01-01\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors['dependents[0].birthDate']").exists());
        // 古い版本号
        save(member, me, 2026, "null", "").andExpect(status().isOk());
        save(member, me, 2026, 5, "")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.optimisticLock"));
    }

    /**
     * 12 月に支給する給与（演示：2026-11 の給与計算、支給日 2026-12-25）で年税額を計算し、過不足を「年末調整過不足」行で精算する。
     * 田中（E0005、viewer）は前職分あり。人事は計算結果をいつでも、本人は給与計算の確定後に見られる
     */
    @Test
    void decemberPayrollSettlesTheYear() throws Exception {
        var viewer = login("viewer", "viewer123");
        var hr = login("hr", "viewer123");
        var me = employeeId("E0005");
        var saved =
                body(json(put("/api/year-end/employees/" + me).param("year", "2026"), viewer, """
                {"version":null,"lifeNewGeneral":"80000","prevPayment":"2000000","prevSocialInsurance":"300000",
                 "prevTax":"40000","dependents":[%s]}""".formatted(CHILD)));
        String id = JsonPath.read(saved, "$.id");
        var approval = body(json(
                post("/api/year-end/employees/" + me + "/approval").param("year", "2026"),
                viewer,
                "{\"version\":%d}".formatted((Integer) JsonPath.read(saved, "$.version"))));
        approval(hr, JsonPath.read(approval, "$.id"), "approve", null).andExpect(status().isOk());

        // 給与計算をやり直すと年末調整の行が付く
        var runs = body(get("/api/payroll/runs").header(HttpHeaders.AUTHORIZATION, hr));
        String runId = JsonPath.read(runs, "$.list[0].id");
        int runVersion = JsonPath.read(runs, "$.list[0].version");
        var detail = body(json(
                post("/api/payroll/runs/" + runId + "/recalculate"), hr, "{\"version\":%d}".formatted(runVersion)));
        List<String> slipIds = JsonPath.read(detail, "$.payslips[?(@.code == 'E0005')].id");
        var slip = body(get("/api/payroll/runs/" + runId + "/payslips/" + slipIds.getFirst())
                .header(HttpHeaders.AUTHORIZATION, hr));
        var taxable = new BigDecimal((String) JsonPath.read(slip, "$.taxable"));
        var social = sum(slip, "HEALTH", "CARE", "CHILD", "PENSION", "EMPLOYMENT");
        var withheld = sum(slip, "INCOME_TAX");
        var expected = YearEndCalculator.calculate(
                YearEndRules.of(2026).orElseThrow(),
                new YearEndCalculator.Input(
                        2026,
                        taxable.longValue() + 2_000_000,
                        social.longValue() + 300_000,
                        withheld.longValue() + 40_000,
                        Disability.NONE,
                        WidowStatus.NONE,
                        false,
                        0,
                        new YearEndCalculator.Insurance(80_000, 0, 0, 0, 0, 0, 0),
                        List.of(new YearEndCalculator.Dependent(
                                DependentRelation.CHILD, LocalDate.of(2010, 6, 15), 0, true, Disability.GENERAL)),
                        0));
        // 16 歳の子（一般の扶養親族・障害者）・基礎控除 104 万円
        assertThat(expected.dependent()).isEqualTo(380_000);
        assertThat(expected.disability()).isEqualTo(270_000);
        assertThat(expected.basic()).isEqualTo(1_040_000);
        assertThat(expected.difference()).isNotZero();
        assertThat(sum(slip, "YEAR_END")).isEqualByComparingTo(BigDecimal.valueOf(expected.difference()));

        // 人事：計算結果（給与計算は下書き）
        var hrView = body(get("/api/year-end/" + id).header(HttpHeaders.AUTHORIZATION, hr));
        assertThat((String) JsonPath.read(hrView, "$.result.annualTax"))
                .isEqualTo(String.valueOf(expected.annualTax()));
        assertThat((String) JsonPath.read(hrView, "$.result.withheldTax"))
                .isEqualTo(String.valueOf(expected.withheldTax()));
        assertThat((String) JsonPath.read(hrView, "$.result.difference"))
                .isEqualTo(String.valueOf(expected.difference()));
        assertThat((Boolean) JsonPath.read(hrView, "$.result.runConfirmed")).isFalse();
        assertThat((Boolean) JsonPath.read(hrView, "$.result.stale")).isFalse();
        mvc.perform(get("/api/year-end")
                        .param("year", "2026")
                        .param("keyword", "E0005")
                        .header(HttpHeaders.AUTHORIZATION, hr))
                .andExpect(jsonPath("$.list[0].difference").value(String.valueOf(expected.difference())));
        // 本人：確定前は見えない → 確定後に見える
        mvc.perform(get("/api/year-end/mine").param("year", "2026").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(jsonPath("$.result").doesNotExist());
        int version = JsonPath.read(detail, "$.run.version");
        mvc.perform(json(post("/api/payroll/runs/" + runId + "/confirm"), hr, "{\"version\":%d}".formatted(version)))
                .andExpect(status().isOk());
        mvc.perform(get("/api/year-end/mine").param("year", "2026").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(jsonPath("$.result.difference").value(String.valueOf(expected.difference())));

        // 申告のない社員には警告、計算後に申告を差し戻すと「再計算が必要」
        List<String> memberWarnings = JsonPath.read(detail, "$.payslips[?(@.code == 'E0008')].warnings[*]");
        assertThat(memberWarnings).contains("year_end_not_confirmed");
        int confirmedVersion = JsonPath.read(hrView, "$.version");
        mvc.perform(json(post("/api/year-end/" + id + "/reopen"), hr, """
                        {"version":%d,"reason":"再確認"}""".formatted(confirmedVersion)))
                .andExpect(status().isOk());
        mvc.perform(get("/api/year-end/" + id).header(HttpHeaders.AUTHORIZATION, hr))
                .andExpect(jsonPath("$.result.stale").value(true));
    }

    /** 規則のない年（演示：2028 年支給）の 12 月給与は、申告の有無より先に「規則なし」を警告する */
    @Test
    void decemberPayrollWithoutRulesWarnsRulesMissing() throws Exception {
        var hr = login("hr", "viewer123");
        var created = body(json(post("/api/payroll/runs"), hr, "{\"month\":\"2026-10\",\"payDate\":\"2028-12-25\"}"));
        List<String> warnings = JsonPath.read(created, "$.payslips[?(@.code == 'E0008')].warnings[*]");
        assertThat(warnings).contains("year_end_rules_missing").doesNotContain("year_end_not_confirmed");
    }

    private static BigDecimal sum(String slip, String... codes) {
        var total = BigDecimal.ZERO;
        for (var code : codes) {
            List<String> amounts = JsonPath.read(slip, "$.lines[?(@.code == '%s')].amount".formatted(code));
            for (var a : amounts) total = total.add(new BigDecimal(a));
        }
        return total;
    }

    @Test
    void permissions() throws Exception {
        var member = login("member", "viewer123");
        var hr = login("hr", "viewer123");
        var viewer = employeeId("E0005");
        // 他人の申告は見られない・入力できない
        mvc.perform(get("/api/year-end/employees/" + viewer).header(HttpHeaders.AUTHORIZATION, member))
                .andExpect(status().isForbidden());
        save(member, viewer, 2026, "null", "").andExpect(status().isForbidden());
        mvc.perform(get("/api/year-end").header(HttpHeaders.AUTHORIZATION, member))
                .andExpect(status().isForbidden());
        // 人事は代理入力できる
        save(hr, viewer, 2026, "null", "\"socialInsurance\":\"12000\",")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.socialInsurance").value("12000"));
        // BP は対象外
        mvc.perform(get("/api/year-end/mine").header(HttpHeaders.AUTHORIZATION, login("bp", "viewer123")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.yearEndNotEligible"));
        // 一覧に BP は含まれない
        var list = body(get("/api/year-end")
                .param("year", "2026")
                .param("pageSize", "100")
                .header(HttpHeaders.AUTHORIZATION, hr));
        assertThat(JsonPath.<List<String>>read(list, "$.list[*].employeeType")).doesNotContain("partner", "freelance");
        mvc.perform(get("/api/year-end/mine")).andExpect(status().isUnauthorized());
    }
}
