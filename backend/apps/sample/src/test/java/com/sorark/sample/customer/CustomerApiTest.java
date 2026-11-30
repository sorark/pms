package com.sorark.sample.customer;

import static org.hamcrest.Matchers.everyItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.sorark.sample.ApiTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;

class CustomerApiTest extends ApiTestSupport {

    private static final String NEW_CUSTOMER =
            "{\"name\":\"测试客户\",\"email\":\"new@example.com\",\"level\":\"key\",\"status\":\"active\",\"currency\":\"JPY\"}";

    @Test
    void listSupportsPagingFilteringAndSorting() throws Exception {
        var token = adminToken();
        mvc.perform(get("/api/customers?page=2&pageSize=10").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(57))
                .andExpect(jsonPath("$.page").value(2))
                .andExpect(jsonPath("$.list", hasSize(10)));

        mvc.perform(get("/api/customers?level=key&pageSize=100").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(jsonPath("$.list[*].level", everyItem(is("key"))));

        mvc.perform(get("/api/customers?keyword=customer57").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.list[0].email").value("customer57@example.com"));

        mvc.perform(get("/api/customers?sort=createdAt.asc").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(jsonPath("$.list[0].email").value("customer1@example.com"));
    }

    @Test
    void crudFlow() throws Exception {
        var token = adminToken();
        var created = mvc.perform(post("/api/customers")
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(NEW_CUSTOMER))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.level").value("key"))
                .andReturn()
                .getResponse()
                .getContentAsString();
        String id = JsonPath.read(created, "$.id");

        mvc.perform(put("/api/customers/" + id)
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(NEW_CUSTOMER.replace("测试客户", "改名客户").replace("}", ",\"version\":0}")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("改名客户"))
                .andExpect(jsonPath("$.version").value(1));

        // 删除也检查版本：缺少版本 400，版本过期（已被他人修改）409，数据保留
        mvc.perform(delete("/api/customers/" + id).header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.badRequest"));
        mvc.perform(delete("/api/customers/" + id).param("version", "0").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.optimisticLock"));
        mvc.perform(get("/api/customers/" + id).header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().isOk());
        mvc.perform(delete("/api/customers/" + id).param("version", "1").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().isNoContent());
        mvc.perform(get("/api/customers/" + id).header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("error.customerNotFound"));
    }

    @Test
    void validationErrorsAreLocalized() throws Exception {
        mvc.perform(
                        post("/api/customers")
                                .header(HttpHeaders.AUTHORIZATION, adminToken())
                                .header(HttpHeaders.ACCEPT_LANGUAGE, "zh-CN")
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        "{\"name\":\"a\",\"email\":\"bad\",\"level\":\"key\",\"status\":\"active\",\"currency\":\"JPY\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.name").value("2-20 个字符"))
                .andExpect(jsonPath("$.fieldErrors.email").value("邮箱格式不正确"));
    }

    @Test
    void duplicateEmailReturnsConflict() throws Exception {
        mvc.perform(post("/api/customers")
                        .header(HttpHeaders.AUTHORIZATION, adminToken())
                        .header(HttpHeaders.ACCEPT_LANGUAGE, "en")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(NEW_CUSTOMER.replace("new@example.com", "customer1@example.com")))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.message").value("Email already exists"));
    }

    @Test
    void viewerCannotModify() throws Exception {
        var token = login("viewer", "viewer123");
        mvc.perform(get("/api/customers").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().isOk());
        mvc.perform(post("/api/customers")
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .header(HttpHeaders.ACCEPT_LANGUAGE, "ja")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(NEW_CUSTOMER))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.message").value("権限がありません"));
    }

    private String customer(String email, String creditLimit, String currency) {
        return "{\"name\":\"金额客户\",\"email\":\"" + email + "\",\"level\":\"key\",\"status\":\"active\","
                + "\"creditLimit\":" + creditLimit + ",\"currency\":\"" + currency + "\"}";
    }

    private String customerWithoutCurrency(String email, String creditLimit) {
        return "{\"name\":\"金额客户\",\"email\":\"" + email + "\",\"level\":\"key\",\"status\":\"active\",\"creditLimit\":"
                + creditLimit + "}";
    }

    /** sample 只启用 JPY（raku.money.currencies: [JPY]），与 pms 初期一致 */
    @Test
    void singleCurrencyDefaultsAndScale() throws Exception {
        var token = adminToken();
        mvc.perform(get("/api/settings/money").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(jsonPath("$.currencies", org.hamcrest.Matchers.contains("JPY")))
                .andExpect(jsonPath("$.defaultCurrency").value("JPY"));

        // 省略币种 → 默认 JPY；数字形式的请求也可以，响应为字符串
        mvc.perform(post("/api/customers")
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(customerWithoutCurrency("jpy@example.com", "1000000")))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.creditLimit").value("1000000"))
                .andExpect(jsonPath("$.currency").value("JPY"));

        // 未启用的币种：400
        mvc.perform(post("/api/customers")
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .header(HttpHeaders.ACCEPT_LANGUAGE, "zh-CN")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(customer("usd@example.com", "\"1\"", "USD")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.currencyNotAllowed"))
                .andExpect(jsonPath("$.message").value("系统未启用币种 USD"));

        // JPY 带小数：400
        mvc.perform(post("/api/customers")
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .header(HttpHeaders.ACCEPT_LANGUAGE, "zh-CN")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(customerWithoutCurrency("bad@example.com", "\"1000.5\"")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.amountScale"))
                .andExpect(jsonPath("$.message").value("JPY 的金额最多 0 位小数"));

        // 负数、超过 13 位整数：字段校验错误
        for (var bad : new String[] {"\"-1\"", "\"12345678901234\""}) {
            mvc.perform(post("/api/customers")
                            .header(HttpHeaders.AUTHORIZATION, token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(customerWithoutCurrency("x@example.com", bad)))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.fieldErrors.creditLimit").exists());
        }

        // 不存在的币种代码：400
        mvc.perform(post("/api/customers")
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(customer("xxx@example.com", "\"1\"", "XYZ")))
                .andExpect(status().isBadRequest());
    }

    @Test
    void openApiDescribesMoneyAsString() throws Exception {
        mvc.perform(get("/v3/api-docs"))
                .andExpect(jsonPath("$.components.schemas.CustomerResponse.properties.creditLimit.type")
                        .value(org.hamcrest.Matchers.hasItem("string")))
                .andExpect(jsonPath("$.components.schemas.CustomerResponse.properties.currency.type")
                        .value("string"));
    }
}
