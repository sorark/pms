package com.sorark.pms;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.sorark.raku.system.job.JobWorker;
import jakarta.persistence.EntityManager;
import java.nio.charset.StandardCharsets;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.ResultMatcher;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/**
 * 月度粗利。演示数据：10 月分は請求書（第一開発部の J2026-0001、税抜 1,475,000）が確定、仕入は 2 件確定
 * （第一開発部の PG 600,000、デジタルサービス事業部の派遣 547,200）。11 月分は請求・仕入とも下書きなので計上しない。
 */
class ProfitApiTest extends ApiTestSupport {

    @Autowired
    private JdbcClient jdbc;

    @Autowired
    private EntityManager entityManager;

    @Autowired
    private JobWorker worker;

    private MockHttpServletRequestBuilder profits(String token, String... params) {
        var request = get("/api/profits").header(HttpHeaders.AUTHORIZATION, token);
        for (int i = 0; i < params.length; i += 2) request = request.param(params[i], params[i + 1]);
        return request;
    }

    /** 配列の各要素の値（順序どおり） */
    private static ResultMatcher values(String path, String... expected) {
        return r -> assertThat(
                        JsonPath.<List<String>>read(r.getResponse().getContentAsString(StandardCharsets.UTF_8), path))
                .containsExactly(expected);
    }

    @Test
    void byMonthDeptAndOrder() throws Exception {
        var bucho = login("bucho", "viewer123");
        mvc.perform(profits(bucho, "from", "2026-09", "to", "2026-12"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.groupBy").value("dept"))
                // 推移は期間の全ての月（データのない月は 0）
                .andExpect(values("$.months[*].month", "2026-09", "2026-10", "2026-11", "2026-12"))
                .andExpect(jsonPath("$.months[0].amounts.sales").value("0"))
                .andExpect(jsonPath("$.months[0].amounts.rate").doesNotExist())
                .andExpect(jsonPath("$.months[1].amounts.sales").value("1475000"))
                .andExpect(jsonPath("$.months[1].amounts.cost").value("1147200"))
                .andExpect(jsonPath("$.months[1].amounts.profit").value("327800"))
                .andExpect(jsonPath("$.months[1].amounts.rate").value("22.2"))
                // 11 月：受注に関連付けた経費精算（経理確認済み、交通費 1,520 円）が原価に入る
                .andExpect(jsonPath("$.months[2].amounts.cost").value("1520"))
                // 部署別は粗利の多い順
                .andExpect(values("$.rows[*].code", "SS1", "DS"))
                .andExpect(jsonPath("$.rows[0].amounts.profit").value("873480"))
                .andExpect(jsonPath("$.rows[0].amounts.rate").value("59.2"))
                .andExpect(jsonPath("$.rows[1].amounts.profit").value("-547200"))
                .andExpect(jsonPath("$.totals[0].currency").value("JPY"))
                .andExpect(jsonPath("$.totals[0].amounts.profit").value("326280"));

        // 部署は下位部署を含む：システムソリューション事業部 = 第一開発部のみ
        var ss = idOf("/api/depts", "SS", bucho);
        mvc.perform(profits(bucho, "from", "2026-10", "to", "2026-10", "deptId", ss))
                .andExpect(values("$.rows[*].code", "SS1"))
                .andExpect(jsonPath("$.totals[0].amounts.sales").value("1475000"))
                .andExpect(jsonPath("$.totals[0].amounts.cost").value("600000"));

        // 受注別：受注のない発注の仕入は「受注なし」（id・番号が null）
        jdbc.sql("""
                        update purchase_order set sales_order_id = null
                        where id in (select purchase_order_id from supplier_bill where subtotal = 547200)""").update();
        entityManager.clear();
        mvc.perform(profits(bucho, "from", "2026-10", "to", "2026-10", "groupBy", "order"))
                .andExpect(jsonPath("$.groupBy").value("order"))
                .andExpect(jsonPath("$.rows.length()").value(2))
                .andExpect(jsonPath("$.rows[0].code").value("J2026-0001"))
                .andExpect(jsonPath("$.rows[0].name").value("基幹システム保守・開発支援"))
                .andExpect(jsonPath("$.rows[1].id").doesNotExist())
                .andExpect(jsonPath("$.rows[1].code").doesNotExist())
                .andExpect(jsonPath("$.rows[1].amounts.cost").value("547200"));

        // 仕入を下書きに戻すと原価から外れる
        jdbc.sql("update supplier_bill set status = 'DRAFT' where subtotal = 600000")
                .update();
        mvc.perform(profits(bucho, "from", "2026-10", "to", "2026-10"))
                .andExpect(jsonPath("$.totals[0].amounts.cost").value("547200"));
    }

    @Test
    void validationAndPermissions() throws Exception {
        var keiri = login("keiri", "viewer123");
        mvc.perform(profits(keiri))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.months.length()").value(12));
        mvc.perform(profits(keiri, "from", "2026-12", "to", "2026-10"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.profitRange"))
                .andExpect(jsonPath("$.fieldErrors.from").exists());
        mvc.perform(profits(keiri, "from", "2023-01", "to", "2026-01"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.profitRangeMax"));
        mvc.perform(profits(keiri, "from", "2024-02", "to", "2027-01")).andExpect(status().isOk());
        mvc.perform(profits(keiri, "to", "2026/10")).andExpect(status().isBadRequest());
        mvc.perform(profits(keiri, "groupBy", "partner")).andExpect(status().isBadRequest());

        // 一般社員・閲覧者は見られない
        mvc.perform(profits(login("member", "viewer123"))).andExpect(status().isForbidden());
        mvc.perform(profits(login("viewer", "viewer123"))).andExpect(status().isForbidden());
        mvc.perform(get("/api/profits")).andExpect(status().isUnauthorized());
    }

    @Test
    void exportsCsv() throws Exception {
        var keiri = login("keiri", "viewer123");
        var job = body(post("/api/profits/export")
                .param("from", "2026-10")
                .param("to", "2026-11")
                .header(HttpHeaders.AUTHORIZATION, keiri)
                .header(HttpHeaders.ACCEPT_LANGUAGE, "ja"));
        String id = JsonPath.read(job, "$.id");
        worker.runPending();
        var done = body(get("/api/jobs/" + id)
                .header(HttpHeaders.AUTHORIZATION, keiri)
                .header(HttpHeaders.ACCEPT_LANGUAGE, "ja"));
        assertThat((String) JsonPath.read(done, "$.status")).isEqualTo("succeeded");
        assertThat((String) JsonPath.read(done, "$.title")).isEqualTo("月次粗利の出力");
        String fileId = JsonPath.read(done, "$.resultFile.id");
        assertThat((String) JsonPath.read(done, "$.resultFile.name")).isEqualTo("profits-202610-202611.csv");
        var csv = new String(
                mvc.perform(get("/api/files/" + fileId + "/content").header(HttpHeaders.AUTHORIZATION, keiri))
                        .andReturn()
                        .getResponse()
                        .getContentAsByteArray(),
                StandardCharsets.UTF_8);
        assertThat(csv.replace("﻿", "").strip().split("\r\n"))
                .containsExactly(
                        "区分,月 / コード,名称,通貨,売上,原価,粗利,粗利率（%）",
                        "月,2026-10,,JPY,1475000,1147200,327800,22.2",
                        "月,2026-11,,JPY,0,1520,-1520,",
                        "部署,SS1,第一開発部,JPY,1475000,601520,873480,59.2",
                        "部署,DS,デジタルサービス事業部,JPY,0,547200,-547200,",
                        "合計,2026-10〜2026-11,,JPY,1475000,1148720,326280,22.1");

        // 条件の誤りは提交時に 400
        mvc.perform(post("/api/profits/export")
                        .param("from", "2026-12")
                        .param("to", "2026-10")
                        .header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(status().isBadRequest());
        mvc.perform(post("/api/profits/export").header(HttpHeaders.AUTHORIZATION, login("member", "viewer123")))
                .andExpect(status().isForbidden());
    }
}
