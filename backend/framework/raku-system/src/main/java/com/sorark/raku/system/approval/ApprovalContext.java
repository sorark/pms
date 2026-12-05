package com.sorark.raku.system.approval;

import java.util.UUID;
import tools.jackson.databind.json.JsonMapper;

/** 最终承认时传给 {@link ApprovalHandler#onApproved} 的信息。 */
public final class ApprovalContext {

    private final UUID requestId;
    private final UUID applicantId;
    private final UUID approverId;
    private final String snapshotJson;
    private final JsonMapper json;

    ApprovalContext(UUID requestId, UUID applicantId, UUID approverId, String snapshotJson, JsonMapper json) {
        this.requestId = requestId;
        this.applicantId = applicantId;
        this.approverId = approverId;
        this.snapshotJson = snapshotJson;
        this.json = json;
    }

    public UUID requestId() {
        return requestId;
    }

    public UUID applicantId() {
        return applicantId;
    }

    /** 最后一步的承认人 */
    public UUID approverId() {
        return approverId;
    }

    /** 申请时保存的当前值（{@link ApprovalHandler#snapshot}）；没有时为 null */
    public <T> T snapshot(Class<T> type) {
        return snapshotJson == null ? null : json.readValue(snapshotJson, type);
    }
}
