package com.sorark.pms.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.sorark.pms.ApiTestSupport;
import com.sorark.pms.ai.StubChatModel.ToolCall;
import java.util.List;
import java.util.regex.Pattern;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.TestPropertySource;
import tools.jackson.databind.json.JsonMapper;

/**
 * AI 写 SQL 查询（query_database）：视图的权限在数据库层面生效、只读、只允许一条 SELECT、姓名按值换成代号、
 * 执行的 SQL 返回给画面、图表。用替身模型，不调用外部服务。
 */
@TestPropertySource(properties = "raku.ai.enabled=true")
@Import(AiSqlApiTest.StubModelConfig.class)
class AiSqlApiTest extends ApiTestSupport {

    @TestConfiguration
    static class StubModelConfig {
        @Bean
        @Primary
        StubChatModel stubChatModel() {
            return new StubChatModel();
        }
    }

    static final Pattern TOKEN = Pattern.compile("\\[\\[P:[0-9a-f]{8}]]");

    @Autowired
    StubChatModel model;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    JsonMapper jsonMapper;

    String lastResponse;

    @BeforeEach
    void resetModel() {
        model.reset();
        model.toolCalling = true;
        model.reply = "OK";
    }

    /** 让 AI 执行一条 SQL，返回发给 AI 的结果（JSON） */
    private String query(String token, String sql) throws Exception {
        return query(token, sql, null);
    }

    private String query(String token, String sql, String chart) throws Exception {
        var args = new java.util.LinkedHashMap<String, Object>();
        args.put("purpose", "テスト");
        args.put("sql", sql);
        if (chart != null) args.put("chart", jsonMapper.readTree(chart));
        model.toolCalls.clear();
        model.toolResults.clear();
        model.toolCalls.add(new ToolCall("query_database", jsonMapper.writeValueAsString(args)));
        lastResponse = mvc.perform(post("/api/ai/chat")
                        .header("Authorization", token)
                        .header("Accept-Language", "ja")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"messages\":[{\"role\":\"user\",\"content\":\"q\"}],\"screens\":[]}"))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();
        return model.lastToolResult();
    }

    private String description() {
        return StubChatModel.toolCallbacks(model.lastPrompt()).stream()
                .filter(c -> c.getToolDefinition().name().equals("query_database"))
                .findFirst()
                .orElseThrow()
                .getToolDefinition()
                .description();
    }

    @Test
    void theDescriptionListsOnlyTheViewsTheUserMayRead() throws Exception {
        // 一般社员：取引先・受注
        query(login("member", "viewer123"), "select 1");
        assertThat(description())
                .contains("\npartners:", "\norders:", "\norder_lines:", "\ndepartments:")
                .doesNotContain("\nemployees:", "\ninvoices:", "\npayments:");

        query(adminToken(), "select 1");
        assertThat(description()).contains("\nemployees:", "\ninvoices:", "\npayment_allocations:");
        // 个人信息的列不存在（取引先的公司地址除外）
        assertThat(description())
                .doesNotContain("  - birth_date", "  - gender", "  - email", "  - phone", "  - account");
    }

    @Test
    void anyConditionCanBeQueriedAndTheNumbersComeFromTheDatabase() throws Exception {
        var sql = "select count(*) as n from employees"
                + " where type = 'regular' and status = 'active' and hire_date <= current_date - interval '1 year'";
        var result = query(adminToken(), sql);
        var expected = jdbc.sql("select count(*) from employee where deleted_at is null and type = 'REGULAR'"
                        + " and (retire_date is null or retire_date >= current_date)"
                        + " and hire_date <= current_date - interval '1 year'")
                .query(Long.class)
                .single();
        assertThat((List<String>) JsonPath.read(result, "$.columns")).containsExactly("n");
        assertThat(((Number) JsonPath.read(result, "$.rows[0][0]")).longValue()).isEqualTo(expected);
        assertThat(expected).isPositive();
        // 执行的 SQL 不发给 AI，显示在回答下方
        assertThat(result).doesNotContain("hire_date");
        assertThat((String) JsonPath.read(lastResponse, "$.queries[0].query")).isEqualTo(sql);
        assertThat((String) JsonPath.read(lastResponse, "$.queries[0].title")).isEqualTo("テスト");
    }

    @Test
    void employeeNamesAreTokensEvenWhenAliasedOrConcatenated() throws Exception {
        var result = query(
                adminToken(),
                "select code, name as who, name || 'さん' as greeting, string_agg(name, '、') over () as everyone"
                        + " from employees order by code limit 3");
        var names = jdbc.sql("select name from employee where deleted_at is null order by code limit 3")
                .query(String.class)
                .list();
        for (var name : names) assertThat(result).doesNotContain(name);
        assertThat((String) JsonPath.read(result, "$.rows[0][1]")).matches(TOKEN);
        assertThat((String) JsonPath.read(result, "$.rows[0][2]")).matches(TOKEN.pattern() + "さん");
        assertThat((String) JsonPath.read(result, "$.rows[0][3]"))
                .contains("[[P:")
                .contains("、");
    }

    @Test
    void viewsWithoutPermissionAndBaseTablesCannotBeRead() throws Exception {
        var member = login("member", "viewer123");
        // 有权限的视图可以读
        assertThat(query(member, "select count(*) from orders")).doesNotContain("error");
        // 没有社员・请求的权限：数据库层面拒绝
        assertThat(query(member, "select count(*) from employees")).contains("permission denied");
        assertThat(query(member, "select count(*) from ai.invoices")).contains("permission denied");
        // 原始表、系统表都读不到（管理员也一样）
        var admin = adminToken();
        assertThat(query(admin, "select count(*) from public.employee")).contains("permission denied");
        assertThat(query(admin, "select password_hash from sys.users")).contains("permission denied");
    }

    @Test
    void onlyOneReadOnlySelectIsAllowed() throws Exception {
        var admin = adminToken();
        assertThat(query(admin, "select 1; delete from employee")).contains("Only one statement");
        assertThat(query(admin, "delete from ai.orders")).contains("Only a SELECT");
        assertThat(query(admin, "select set_config('role', current_user, false)"))
                .contains("set_config");
        assertThat(query(admin, "with d as (delete from orders returning 1) select * from d"))
                .contains("SQL error");
        assertThat(query(admin, "select pg_sleep(10)")).contains("SQL error");
        // 什么都没被删
        assertThat(jdbc.sql("select count(*) from sales_order where deleted_at is null")
                        .query(Long.class)
                        .single())
                .isPositive();
    }

    @Test
    void atMost100RowsAreReturned() throws Exception {
        var result = query(adminToken(), "select g from generate_series(1, 150) g");
        assertThat((Integer) JsonPath.read(result, "$.rowCount")).isEqualTo(SqlQueryTool.MAX_ROWS);
        assertThat((Boolean) JsonPath.read(result, "$.truncated")).isTrue();
    }

    @Test
    void theResultCanBeDrawnAsAChart() throws Exception {
        var result = query(
                adminToken(),
                "select status, count(*) as orders, sum(amount) as amount from orders group by status order by status",
                "{\"title\":\"状態別\",\"categoryColumn\":\"status\",\"valueColumns\":[\"orders\",\"amount\"]}");
        assertThat((String) JsonPath.read(result, "$.chart.chartId")).isEqualTo("C1");
        assertThat((List<?>) JsonPath.read(result, "$.chart.series")).hasSize(2);

        // 社员姓名作为分类：发给 AI 的是代号
        var byOwner = query(
                adminToken(),
                "select owner_name, count(*) as n from orders group by owner_name order by n desc limit 5",
                "{\"title\":\"担当別\",\"categoryColumn\":\"owner_name\",\"valueColumns\":[\"n\"]}");
        assertThat((String) JsonPath.read(byOwner, "$.chart.categories[0]")).matches(TOKEN);
    }

    @Test
    void validationRejectsMultipleStatementsAndNonSelects() {
        assertThat(SqlQueryTool.validate("  select 1 ;; ")).isEqualTo("select 1");
        assertThat(SqlQueryTool.validate("WITH x AS (select 1) select * from x"))
                .startsWith("WITH");
        assertThatThrownBy(() -> SqlQueryTool.validate("select 1; select 2")).hasMessageContaining("one statement");
        assertThatThrownBy(() -> SqlQueryTool.validate("insert into x values (1)"))
                .hasMessageContaining("SELECT");
        assertThatThrownBy(() -> SqlQueryTool.validate("select * from U&\"\\0065mployee\""))
                .hasMessageContaining("Unicode");
    }
}
