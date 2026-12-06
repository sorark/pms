package com.sorark.raku.ai.tools;

import com.fasterxml.jackson.annotation.JsonPropertyDescription;
import com.sorark.raku.ai.tool.AiSensitive;
import com.sorark.raku.ai.tool.AiTool;
import com.sorark.raku.system.approval.ApprovalDtos.ApprovalQuery;
import com.sorark.raku.system.approval.ApprovalService;
import com.sorark.raku.system.approval.ApprovalStatus;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

/**
 * 框架自带的工具：查询承认申请。范围与画面相同（承认待ち、申请一览、処理済み、全部申请），权限由 ApprovalService 检查。
 * 概要（summary）可能含姓名等，不发送。
 */
public class ApprovalSearchTool implements AiTool<ApprovalSearchTool.Params> {

    static final int MAX_ROWS = 20;

    private final ApprovalService approvals;

    public ApprovalSearchTool(ApprovalService approvals) {
        this.approvals = approvals;
    }

    public record Params(
            @JsonPropertyDescription(
                    "inbox: waiting for my approval (default); mine: requests I submitted; processed: requests I"
                            + " approved, returned or rejected; all: every request I am allowed to view")
            String scope,

            @JsonPropertyDescription("pending, returned, approved, rejected or withdrawn")
            String status,

            @JsonPropertyDescription("Request type code (see 'type' in results)")
            String type,

            @JsonPropertyDescription("Part of the applicant's name or of the request summary")
            String keyword) {}

    public record Row(
            UUID id,
            String link,
            String type,
            String typeName,
            ApprovalStatus status,
            String stepName,
            @AiSensitive(AiSensitive.Kind.NAME) String applicantName,
            Instant submittedAt,
            Instant completedAt) {}

    public record Result(long total, List<Row> rows) {}

    @Override
    public String name() {
        return "search_approvals";
    }

    @Override
    public String description() {
        return "Search approval requests (workflow applications). Returns at most " + MAX_ROWS
                + " rows, newest first, and the total count. Each row has a link to its detail screen.";
    }

    @Override
    public Class<Params> paramsType() {
        return Params.class;
    }

    @Override
    public Object call(Params p) {
        String status = null;
        if (p.status() != null && !p.status().isBlank()) {
            try {
                status = ApprovalStatus.from(p.status().strip()).value();
            } catch (IllegalArgumentException e) {
                throw new IllegalArgumentException("status must be pending, returned, approved, rejected or withdrawn");
            }
        }
        var q = new ApprovalQuery(1, MAX_ROWS, blankToNull(p.type()), status, blankToNull(p.keyword()));
        var scope = p.scope() == null ? "inbox" : p.scope().strip().toLowerCase(Locale.ROOT);
        var page = switch (scope) {
            case "mine" -> approvals.mine(q);
            case "processed" -> approvals.processed(q);
            case "all" -> approvals.all(q);
            default -> approvals.inbox(q);
        };
        var rows = page.list().stream()
                .map(r -> new Row(
                        r.id(),
                        "/approvals/" + r.id(),
                        r.type(),
                        r.typeName(),
                        r.status(),
                        r.stepName(),
                        r.applicantName(),
                        r.submittedAt(),
                        r.completedAt()))
                .toList();
        return new Result(page.total(), rows);
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.strip();
    }
}
