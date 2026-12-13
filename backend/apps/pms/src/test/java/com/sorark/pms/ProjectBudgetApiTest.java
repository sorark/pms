package com.sorark.pms;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import java.time.LocalDate;
import java.time.ZoneId;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * プロジェクト第 3 段階：社員の原価単価（履歴）とプロジェクトの予算・実績。演示数据：P{年}-0001 さくら（予算 売上 2,400 万・原価
 * 1,600 万・3,200 時間）、田中（E0005）の 11 月の作業（承認済み、受注 J-0001 の明細）、田中の単価は 2026-04 から 3,500・2026-10 から
 * 3,800
 */
class ProjectBudgetApiTest extends ApiTestSupport {

    @Autowired
    JdbcClient jdbc;

    private String sakura() {
        var number = "P%d-0001".formatted(LocalDate.now(ZoneId.of("Asia/Tokyo")).getYear());
        return jdbc.sql("select id::text from project where number = :n")
                .param("n", number)
                .query(String.class)
                .single();
    }

    private String employeeId(String code) {
        return jdbc.sql("select id::text from employee where code = :c")
                .param("c", code)
                .query(String.class)
                .single();
    }

    @Test
    void costRatesKeepHistoryAndOnlyEmployedStaff() throws Exception {
        var hr = login("hr", "viewer123");
        var tanaka = employeeId("E0005");
        var url = "/api/employees/" + tanaka + "/cost-rates";
        mvc.perform(get(url).header(HttpHeaders.AUTHORIZATION, hr))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].startMonth").value("2026-10"))
                .andExpect(jsonPath("$[0].endMonth").doesNotExist())
                .andExpect(jsonPath("$[0].hourlyRate").value("3800"))
                .andExpect(jsonPath("$[1].startMonth").value("2026-04"))
                .andExpect(jsonPath("$[1].endMonth").value("2026-09"));

        // 同じ月から適用する単価は 1 つ、小数のある円は不可
        mvc.perform(json(post(url), hr, "{\"startMonth\":\"2026-10\",\"hourlyRate\":\"4000\"}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.fieldErrors.startMonth").exists());
        mvc.perform(json(post(url), hr, "{\"startMonth\":\"2027-04\",\"hourlyRate\":\"4000.5\"}"))
                .andExpect(status().isBadRequest());
        var created = body(json(post(url), hr, "{\"startMonth\":\"2027-04\",\"hourlyRate\":\"4000\",\"note\":\"昇給\"}"));
        String id = JsonPath.read(created, "$.id");
        mvc.perform(get(url).header(HttpHeaders.AUTHORIZATION, hr))
                .andExpect(jsonPath("$.length()").value(3))
                .andExpect(jsonPath("$[1].endMonth").value("2027-03"));
        mvc.perform(json(put(url + "/" + id), hr, "{\"startMonth\":\"2027-05\",\"hourlyRate\":\"4100\",\"version\":0}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.startMonth").value("2027-05"))
                .andExpect(jsonPath("$.version").value(1));
        mvc.perform(delete(url + "/" + id).param("version", "0").header(HttpHeaders.AUTHORIZATION, hr))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.optimisticLock"));
        mvc.perform(delete(url + "/" + id).param("version", "1").header(HttpHeaders.AUTHORIZATION, hr))
                .andExpect(status().isNoContent());

        // BP・個人事業主は発注で原価を計上するので登録できない
        mvc.perform(json(
                        post("/api/employees/" + employeeId("B0001") + "/cost-rates"),
                        hr,
                        "{\"startMonth\":\"2026-04\",\"hourlyRate\":\"4000\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.costRateNotEligible"));
        // 権限がなければ参照もできない
        mvc.perform(get(url).header(HttpHeaders.AUTHORIZATION, login("bucho", "viewer123")))
                .andExpect(status().isForbidden());
    }

    @Test
    void budgetAndActualsIncludeLaborCost() throws Exception {
        var bucho = login("bucho", "viewer123");
        var url = "/api/projects/" + sakura() + "/budget";
        var res = body(get(url).header(HttpHeaders.AUTHORIZATION, bucho));
        mvc.perform(get(url).header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.currency").value("JPY"))
                .andExpect(jsonPath("$.budgetSales").value("24000000"))
                .andExpect(jsonPath("$.budgetProfit").value("8000000"))
                .andExpect(jsonPath("$.budgetHours").value("3200.00"))
                .andExpect(jsonPath("$.unratedHours").value("0.00"))
                // 実績：確定した請求（10 月）・仕入・確認済みの経費（11 月の交通費）・労務費
                .andExpect(jsonPath("$.actual.sales").value("1475000"))
                .andExpect(jsonPath("$.actual.purchaseCost").value("600000"))
                .andExpect(jsonPath("$.actual.expenseCost").value("1520"))
                .andExpect(jsonPath("$.actual.cost").value("1144920"))
                .andExpect(jsonPath("$.actual.profit").value("330080"))
                // 消化率：売上 1,475,000 / 24,000,000、原価 1,144,920 / 16,000,000、工数 143 / 3,200
                .andExpect(jsonPath("$.salesRate").value(6.1))
                .andExpect(jsonPath("$.costRate").value(7.2))
                .andExpect(jsonPath("$.hoursRate").value(4.5))
                .andExpect(
                        jsonPath("$.months[?(@.month=='2026-11')].actual.hours").value("143.00"))
                // 11 月は 2026-10 からの単価 3,800 × 143 時間
                .andExpect(jsonPath("$.months[?(@.month=='2026-11')].actual.laborCost")
                        .value("543400"));

        // 単価がなくなると労務費に入らず、未設定の時間として返す
        jdbc.sql("update employee_cost_rate set deleted_at = now() where employee_id = :id::uuid")
                .param("id", employeeId("E0005"))
                .update();
        mvc.perform(get(url).header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(jsonPath("$.unratedHours").value("143.00"))
                .andExpect(jsonPath("$.actual.laborCost").value("0"));

        // 予算の更新：版本号の検査、空にできる
        long version = ((Number) JsonPath.read(res, "$.version")).longValue();
        mvc.perform(json(put(url), bucho, "{\"sales\":\"100\",\"version\":" + (version + 5) + "}"))
                .andExpect(status().isConflict());
        mvc.perform(json(put(url), bucho, "{\"sales\":\"-1\",\"version\":" + version + "}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.sales").exists());
        mvc.perform(json(
                        put(url),
                        bucho,
                        "{\"sales\":\"30000000\",\"cost\":null,\"hours\":null,\"version\":" + version + "}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.budgetSales").value("30000000"))
                .andExpect(jsonPath("$.budgetCost").doesNotExist())
                .andExpect(jsonPath("$.budgetProfit").doesNotExist())
                .andExpect(jsonPath("$.costRate").doesNotExist())
                .andExpect(jsonPath("$.version").value(version + 1));

        // 粗利の参照権限がない一般社員は見られない
        mvc.perform(get(url).header(HttpHeaders.AUTHORIZATION, login("member", "viewer123")))
                .andExpect(status().isForbidden());
    }
}
