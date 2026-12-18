package com.sorark.pms.dashboard;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.sorark.pms.ApiTestSupport;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.ResultActions;

/**
 * ホーム：自分の待ち作業（作業時間・経費・年休）、受注（終了が近い受注・更新済みか）、請求。権限のない部分は null。
 * 演示数据：受注 J-0001「基幹システム保守・開発支援」と J-0002 は同じプロジェクト、中村（member）の書籍の経費は未申請
 */
class DashboardApiTest extends ApiTestSupport {

    @Autowired
    JdbcClient jdbc;

    private final LocalDate today = LocalDate.now(ZoneId.of("Asia/Tokyo"));

    private ResultActions dashboard(String token) throws Exception {
        return mvc.perform(get("/api/dashboard").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().isOk());
    }

    private void setOrder(String title, LocalDate start, LocalDate end) {
        jdbc.sql("update sales_order set start_date = :s, end_date = :e, status = 'ORDERED' where title = :t")
                .param("s", start)
                .param("e", end)
                .param("t", title)
                .update();
    }

    @Test
    void mySummary() throws Exception {
        var month = YearMonth.from(today);
        dashboard(login("member", "viewer123"))
                .andExpect(jsonPath("$.me.worktime[-1:].month").value(month.toString()))
                .andExpect(jsonPath("$.me.expenses.open").value(1))
                .andExpect(jsonPath("$.me.expenses.returned").value(0))
                .andExpect(jsonPath("$.me.leave").exists())
                // 一般社員：受注は参照できる、請求は見られない
                .andExpect(jsonPath("$.orders").exists())
                .andExpect(jsonPath("$.billing").doesNotExist());
        // 社員でない管理者は自分の待ち作業なし
        dashboard(login("admin", "admin123"))
                .andExpect(jsonPath("$.me").doesNotExist())
                .andExpect(jsonPath("$.billing.unbilled.length()").value(2))
                .andExpect(jsonPath("$.billing.unbilled[1].month").value(month.toString()))
                .andExpect(jsonPath("$.billing.receivables").isArray());
        mvc.perform(get("/api/dashboard")).andExpect(status().isUnauthorized());
    }

    @Test
    void expiringOrdersShowWhetherTheContractWasRenewed() throws Exception {
        var bucho = login("bucho", "viewer123");
        var start = today.minusMonths(3);
        setOrder("基幹システム保守・開発支援", start, today.plusDays(20));
        setOrder("基幹システム保守（年間）", start, today.plusDays(200));
        dashboard(bucho)
                .andExpect(jsonPath("$.orders.expiring[?(@.title == '基幹システム保守・開発支援')].renewed")
                        .value(false));
        // 同じプロジェクトに次の期間の受注ができると更新済み
        setOrder("基幹システム保守（年間）", today.plusDays(21), today.plusDays(200));
        dashboard(bucho)
                .andExpect(jsonPath("$.orders.expiring[?(@.title == '基幹システム保守・開発支援')].renewed")
                        .value(true))
                .andExpect(jsonPath("$.orders.expiring[?(@.title == '基幹システム保守（年間）')]")
                        .isEmpty());
        // 60 日より先に終わる受注は入らない
        setOrder("基幹システム保守・開発支援", start, today.plusDays(61));
        dashboard(bucho)
                .andExpect(jsonPath("$.orders.expiring[?(@.title == '基幹システム保守・開発支援')]")
                        .isEmpty());
    }
}
