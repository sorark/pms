package com.sorark.pms.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.sorark.pms.ApiTestSupport;
import com.sorark.pms.ai.StubChatModel.ToolCall;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.ResultActions;

/**
 * AI 助手の作業時間ツール（替身模型、外部服务は呼ばない）：本人だけ / 一覧の権限、姓名は代号、作業内容（備考）は送らない、統計図表。
 * 演示数据（2026-11）：田中（E0005、viewer）は平日 9:00〜18:00（休憩 1h）で承認済み 21 日 = 168h、山本（B0001、bp）は前半だけ未提出。
 */
@TestPropertySource(properties = "raku.ai.enabled=true")
@Import(WorkTimeAiToolsTest.StubModelConfig.class)
class WorkTimeAiToolsTest extends ApiTestSupport {

    @TestConfiguration
    static class StubModelConfig {
        @Bean
        @Primary
        StubChatModel stubChatModel() {
            return new StubChatModel();
        }
    }

    @Autowired
    StubChatModel model;

    @BeforeEach
    void resetModel() {
        model.reset();
        model.toolCalling = true;
        model.reply = "OK";
    }

    private ResultActions chat(String token) throws Exception {
        return mvc.perform(post("/api/ai/chat")
                .header("Authorization", token)
                .header("Accept-Language", "ja")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"messages\":[{\"role\":\"user\",\"content\":\"q\"}],\"screens\":[]}"));
    }

    private String call(String token, String tool, String args) throws Exception {
        model.toolCalls.clear();
        model.toolResults.clear();
        model.toolCalls.add(new ToolCall(tool, args));
        chat(token).andExpect(status().isOk());
        return model.lastToolResult();
    }

    private List<String> offeredTools() {
        return StubChatModel.toolCallbacks(model.lastPrompt()).stream()
                .map(c -> c.getToolDefinition().name())
                .toList();
    }

    @Test
    void everyoneSeesOnlyTheirOwnSheetWithoutTheListPermission() throws Exception {
        // 一般社員：自分の作業表だけ（統計は一覧の権限が必要）
        var member = login("member", "viewer123");
        chat(member).andExpect(status().isOk());
        assertThat(offeredTools()).contains("search_work_times").doesNotContain("worktime_statistics");

        var viewer = login("viewer", "viewer123");
        var mine = call(viewer, "search_work_times", "{\"month\":\"2026-11\"}");
        assertThat((String) JsonPath.read(mine, "$.sheet.employeeCode")).isEqualTo("E0005");
        assertThat((String) JsonPath.read(mine, "$.sheet.status")).isEqualTo("approved");
        assertThat(mine).contains("\"totalHours\":\"168\"").contains("\"utilizationPercent\":\"100.0\"");
        assertThat((String) JsonPath.read(mine, "$.sheet.employeeName")).matches(AiAssistantApiTest.TOKEN);
        assertThat((String) JsonPath.read(mine, "$.sheet.link")).isEqualTo("/worktime?month=2026-11");
        // 作業対象ごとの合計（受注番号・品目）。備考（作業内容）は送らない
        assertThat((String) JsonPath.read(mine, "$.sheet.targets[0].category")).isEqualTo("order");
        assertThat((String) JsonPath.read(mine, "$.sheet.targets[0].orderNumber"))
                .startsWith("J");
        assertThat(mine).doesNotContain("定例会議").doesNotContain("note");

        // 他人・一覧の条件は使えない
        assertThat(call(viewer, "search_work_times", "{\"employeeCode\":\"B0001\"}"))
                .contains("only see your own");
        assertThat(call(viewer, "search_work_times", "{\"status\":\"open\"}")).contains("only see your own");
    }

    @Test
    void theListAndOtherEmployeesNeedTheListPermission() throws Exception {
        var keiri = login("keiri", "viewer123");
        chat(keiri).andExpect(status().isOk());
        assertThat(offeredTools()).contains("search_work_times", "worktime_statistics");

        var list = call(keiri, "search_work_times", "{\"month\":\"2026-11\",\"status\":\"open\"}");
        assertThat((Integer) JsonPath.read(list, "$.total")).isPositive();
        assertThat(list).contains("\"employeeCode\":\"B0001\"").doesNotContain("\"employeeCode\":\"E0005\"");
        assertThat((String) JsonPath.read(list, "$.rows[0].employeeName")).matches(AiAssistantApiTest.TOKEN);
        assertThat((String) JsonPath.read(list, "$.rows[0].link")).startsWith("/worktimes/");

        var bp = call(keiri, "search_work_times", "{\"month\":\"2026-11\",\"employeeCode\":\"B0001\"}");
        assertThat((String) JsonPath.read(bp, "$.sheet.status")).isEqualTo("open");
        assertThat((Integer) JsonPath.read(bp, "$.sheet.days")).isPositive();

        // 不正な値は AI に伝える
        assertThat(call(keiri, "search_work_times", "{\"status\":\"nope\"}")).contains("status must be");
        assertThat(call(keiri, "search_work_times", "{\"month\":\"11月\"}")).contains("month must be yyyy-MM");
    }

    @Test
    void statisticsAreChartsWithNumbersFromTheDatabase() throws Exception {
        var admin = adminToken();
        model.toolCalls.add(new ToolCall(
                "worktime_statistics", "{\"from\":\"2026-10-01\",\"to\":\"2026-12-01\",\"approvedOnly\":true}"));
        model.reply = "[[chart:C1]]";
        chat(admin)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.charts.C1.title").value("合計時間 / 月別（2026-10〜2026-12）"))
                .andExpect(jsonPath("$.charts.C1.unit").value("時間"))
                // データのない月も 0 で並べる。承認済みだけなので 11 月は田中の 168h
                .andExpect(jsonPath("$.charts.C1.categories.length()").value(3))
                .andExpect(jsonPath("$.charts.C1.series.length()").value(2))
                .andExpect(jsonPath("$.charts.C1.series[0].values[1]").value(168));

        assertThat(call(
                        admin,
                        "worktime_statistics",
                        "{\"groupBy\":\"category\",\"from\":\"2026-11-01\",\"to\":\"2026-11-01\"}"))
                .contains("C1");
        assertThat(
                        call(
                                admin,
                                "worktime_statistics",
                                "{\"groupBy\":\"dept\",\"metric\":\"utilization\",\"from\":\"2026-11-01\",\"to\":\"2026-11-01\"}"))
                .contains("C1");
        assertThat(call(admin, "worktime_statistics", "{\"groupBy\":\"category\",\"metric\":\"utilization\"}"))
                .contains("utilization cannot be grouped by category");
        assertThat(call(admin, "worktime_statistics", "{\"from\":\"2023-01-01\",\"to\":\"2026-12-01\"}"))
                .contains("At most 36 months");
    }
}
