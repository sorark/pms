package com.sorark.sample.customer;

import com.fasterxml.jackson.annotation.JsonPropertyDescription;
import com.sorark.raku.ai.tool.AiTool;
import com.sorark.sample.SamplePermissions;
import com.sorark.sample.customer.CustomerDtos.CustomerQuery;
import java.math.BigDecimal;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Currency;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * AI 对话中查询客户（示例）。只返回回答问题需要的项目；邮箱不发给 AI（示例：联系方式视为个人信息）。
 */
@Component
public class CustomerAiTool implements AiTool<CustomerAiTool.Params> {

    static final int MAX_ROWS = 20;

    private final CustomerService customers;

    public CustomerAiTool(CustomerService customers) {
        this.customers = customers;
    }

    public record Params(
            @JsonPropertyDescription("Part of the customer name")
            String keyword,

            @JsonPropertyDescription("key, normal or potential")
            String level,

            @JsonPropertyDescription("active or inactive") String status,

            @JsonPropertyDescription("name.asc, createdAt.desc (default), updatedAt.desc")
            String sort) {}

    /** @param link 客户一览中按名称筛选的画面 */
    public record Row(
            UUID id,
            String name,
            CustomerLevel level,
            CustomerStatus status,
            BigDecimal creditLimit,
            Currency currency,
            Instant createdAt,
            Instant updatedAt,
            String link) {}

    public record Result(long total, List<Row> rows) {}

    @Override
    public String name() {
        return "search_customers";
    }

    @Override
    public String description() {
        return "Search customers (companies) by name, level and status. Returns at most " + MAX_ROWS
                + " rows and the total count. creditLimit is the credit limit amount (string) in currency.";
    }

    @Override
    public Class<Params> paramsType() {
        return Params.class;
    }

    @Override
    public String permission() {
        return SamplePermissions.CUSTOMER_VIEW;
    }

    @Override
    public Object call(Params p) {
        var sort = p.sort() == null || p.sort().isBlank() ? "createdAt.desc" : p.sort();
        var page = customers.list(new CustomerQuery(1, MAX_ROWS, p.keyword(), p.level(), p.status(), sort));
        var rows = page.list().stream()
                .map(c -> new Row(
                        c.id(),
                        c.name(),
                        c.level(),
                        c.status(),
                        c.creditLimit(),
                        c.currency(),
                        c.createdAt(),
                        c.updatedAt(),
                        "/customers?keyword="
                                + URLEncoder.encode(c.name(), StandardCharsets.UTF_8)
                                        .replace("+", "%20")))
                .toList();
        return new Result(page.total(), rows);
    }
}
