package com.sorark.pms.dashboard;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.sorark.pms.ApiTestSupport;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.test.web.servlet.ResultActions;

/** ホーム：自分の待ち作業（作業時間・経費・年休）。演示数据：中村（member）の書籍の経費は未申請 */
class DashboardApiTest extends ApiTestSupport {

    private final LocalDate today = LocalDate.now(ZoneId.of("Asia/Tokyo"));

    private ResultActions dashboard(String token) throws Exception {
        return mvc.perform(get("/api/dashboard").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().isOk());
    }

    @Test
    void mySummary() throws Exception {
        var month = YearMonth.from(today);
        dashboard(login("member", "viewer123"))
                .andExpect(jsonPath("$.me.worktime[-1:].month").value(month.toString()))
                .andExpect(jsonPath("$.me.expenses.open").value(1))
                .andExpect(jsonPath("$.me.expenses.returned").value(0))
                .andExpect(jsonPath("$.me.leave").exists());
        // 社員でない管理者は自分の待ち作業なし
        dashboard(login("admin", "admin123")).andExpect(jsonPath("$.me").doesNotExist());
        mvc.perform(get("/api/dashboard")).andExpect(status().isUnauthorized());
    }
}
