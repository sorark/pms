package com.sorark.pms.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.sorark.pms.ApiTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * 一览的「AI 条件」：AI 筛选生成的 SQL 条件式（aiWhere）以用户的权限只读执行，按 ID 过滤一览。
 * 条件式来自 URL，所以与 query_database 同样受视图的权限限制。
 */
class AiConditionApiTest extends ApiTestSupport {

    @Autowired
    JdbcClient jdbc;

    @Test
    void theDescriptionFollowsTheListPermission() throws Exception {
        var member = login("member", "viewer123");
        var body = mvc.perform(get("/api/ai-conditions/orders").header("Authorization", member))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();
        String description = JsonPath.read(body, "$.description");
        assertThat(description)
                .contains("on the view orders")
                .contains("  - owner_code")
                .contains("partners");
        // 读不到的视图不出现在说明中
        assertThat(description).doesNotContain("employees");

        mvc.perform(get("/api/ai-conditions/employees").header("Authorization", member))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/ai-conditions/users").header("Authorization", member))
                .andExpect(status().isNotFound());
    }

    @Test
    void theListIsFilteredByTheCondition() throws Exception {
        var where = "hire_date <= current_date - interval '1 year' and code < 'E0005'";
        var expected = jdbc.sql("select count(*) from employee where deleted_at is null and type = 'REGULAR'"
                        + " and hire_date <= current_date - interval '1 year' and code < 'E0005'")
                .query(Long.class)
                .single();
        var body = mvc.perform(get("/api/employees")
                        .header("Authorization", adminToken())
                        .param("type", "regular")
                        .param("pageSize", "100")
                        .param("aiWhere", where))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();
        assertThat(((Number) JsonPath.read(body, "$.total")).longValue()).isEqualTo(expected);
        var all = jdbc.sql("select count(*) from employee where deleted_at is null and type = 'REGULAR'")
                .query(Long.class)
                .single();
        assertThat(expected).isPositive().isLessThan(all);

        // 其他一览也可以；子查询中可以用其他能读的视图
        mvc.perform(get("/api/partners")
                        .header("Authorization", adminToken())
                        .param("aiWhere", "code in (select partner_code from orders where status = 'ordered')"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").isNumber());
        // 発注：明細の粗利（受注単価 − 発注単価）で絞り込む
        mvc.perform(
                        get("/api/purchase-orders")
                                .header("Authorization", adminToken())
                                .param(
                                        "aiWhere",
                                        "number in (select purchase_order_number from purchase_order_lines where margin >= 100000)"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.list[0].title").value("基幹システム保守・開発支援（PG 要員）"));
        // 発注の参照権限がない人は発注の視图を読めない
        mvc.perform(get("/api/ai-conditions/purchase_orders").header("Authorization", login("member", "viewer123")))
                .andExpect(status().isForbidden());
        // 没有符合的数据
        mvc.perform(get("/api/orders").header("Authorization", adminToken()).param("aiWhere", "false"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(0));
    }

    @Test
    void invalidOrForbiddenConditionsAreRejected() throws Exception {
        var admin = adminToken();
        // 写错的条件式、多条语句、原始表
        for (var where : new String[] {
            "no_such_column = 1", "true; delete from employee", "id in (select id from public.employee)", "1=1 --"
        })
            mvc.perform(get("/api/orders").header("Authorization", admin).param("aiWhere", where))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value("error.aiConditionInvalid"));

        // 没有社员的查看权限：子查询中也读不到
        mvc.perform(get("/api/orders")
                        .header("Authorization", login("member", "viewer123"))
                        .param("aiWhere", "owner_code in (select code from employees)"))
                .andExpect(status().isBadRequest());
    }
}
