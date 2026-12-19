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
