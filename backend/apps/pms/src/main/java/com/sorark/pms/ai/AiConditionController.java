package com.sorark.pms.ai;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

/** 一览的「AI 条件」：AI 筛选时交给 AI 的条件式说明 */
@RestController
public class AiConditionController {

    private final AiConditionFilter filter;

    AiConditionController(AiConditionFilter filter) {
        this.filter = filter;
    }

    /** @param description AI 写条件式时的说明（可用的列等） */
    public record AiConditionDescription(String description) {}

    /** {@code view}：employees / partners / orders / invoices / payments（需要该一览的查看权限） */
    @GetMapping("/api/ai-conditions/{view}")
    @PreAuthorize("isAuthenticated()")
    public AiConditionDescription description(@PathVariable String view) {
        return new AiConditionDescription(filter.description(view));
    }
}
