package com.sorark.sample.customer;

import static org.hamcrest.Matchers.contains;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.sorark.sample.ApiTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;

/** 业务扩展到外币后：只需追加 raku.money.currencies，表结构与接口不变 */
@TestPropertySource(properties = "raku.money.currencies=JPY,USD,CNY")
class MultiCurrencyApiTest extends ApiTestSupport {

    private static String customer(String email, String creditLimit, String currency) {
        return "{\"name\":\"外币客户\",\"email\":\"" + email + "\",\"level\":\"key\",\"status\":\"active\","
                + "\"creditLimit\":\"" + creditLimit + "\",\"currency\":\"" + currency + "\"}";
    }

    @Test
    void foreignCurrenciesUseTheirOwnScale() throws Exception {
        var token = adminToken();
        mvc.perform(get("/api/settings/money").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(jsonPath("$.currencies", contains("JPY", "USD", "CNY")))
                .andExpect(jsonPath("$.defaultCurrency").value("JPY"));

        mvc.perform(post("/api/customers")
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(customer("usd@example.com", "1234.5", "USD")))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.creditLimit").value("1234.50"))
                .andExpect(jsonPath("$.currency").value("USD"));

        mvc.perform(post("/api/customers")
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(customer("eur@example.com", "1", "EUR")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.currencyNotAllowed"));
    }
}
