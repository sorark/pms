package com.sorark.raku.ai;

import com.sorark.raku.ai.action.AiActionService;
import com.sorark.raku.ai.chat.AiChatDtos.ChatRequest;
import com.sorark.raku.ai.chat.AiChatDtos.ChatResponse;
import com.sorark.raku.ai.chat.AiChatService;
import com.sorark.raku.ai.formfill.FormFillDtos.FormFillRequest;
import com.sorark.raku.ai.formfill.FormFillDtos.FormFillResponse;
import com.sorark.raku.ai.formfill.FormFillDtos.FormFillRowsResponse;
import com.sorark.raku.ai.formfill.FormFillService;
import com.sorark.raku.ai.report.AiReportService;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.system.audit.AuditLog;
import com.sorark.raku.system.job.JobDtos.JobResponse;
import jakarta.validation.Valid;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
public class AiController {

    private final AiAccess access;
    private final FormFillService formFill;
    private final AiChatService chat;
    private final RakuAiProperties properties;
    private final AiActionService actions;
    private final AiReportService reports;

    public AiController(
            AiAccess access,
            FormFillService formFill,
            AiChatService chat,
            RakuAiProperties properties,
            AiActionService actions,
            AiReportService reports) {
        this.access = access;
        this.formFill = formFill;
        this.chat = chat;
        this.properties = properties;
        this.actions = actions;
        this.reports = reports;
    }

    /**
     * AI 报告草稿：作为后台任务生成（任务中心显示进度，完成后下载 Markdown 文件）。params 为该报告的参数。
     */
    @PostMapping("/api/ai/reports/{type}")
    @PreAuthorize("isAuthenticated()")
    @ResponseStatus(HttpStatus.ACCEPTED)
    @AuditLog(value = "ai.report", target = "job")
    public JobResponse report(
            @PathVariable String type, @RequestBody(required = false) Map<String, Object> params, Authentication auth) {
        access.require(auth);
        return reports.submit(type, params, auth);
    }

    /** @param message 执行结果（已按请求语言翻译） */
    public record ActionResult(String message) {}

    /**
     * 执行用户确认的提案（对话的回答中 proposals 的 action 与 params）。权限、校验、乐观锁与通常的修改相同；
     * 提案后数据被他人修改时返回 409。
     */
    @PostMapping("/api/ai/actions/{action}")
    @PreAuthorize("isAuthenticated()")
    @AuditLog("ai.action")
    public ActionResult execute(
            @PathVariable String action, @RequestBody Map<String, Object> params, Authentication auth) {
        access.require(auth);
        if (!properties.chat().enabled()) throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "error.aiUnavailable");
        return new ActionResult(actions.execute(action, params, auth));
    }

    /**
     * 当前用户能使用的 AI 功能（前端据此显示「AI 填入」按钮、AI 助手等）。
     *
     * @param formFill 粘贴内容填表
     * @param chat 对话（AI 助手）
     * @param search 自然语言筛选
     * @param report 报告草稿
     */
    public record AiSettings(boolean formFill, boolean chat, boolean search, boolean report) {}

    @GetMapping("/api/ai/settings")
    @PreAuthorize("isAuthenticated()")
    public AiSettings settings(Authentication auth) {
        var usable = access.usable(auth);
        return new AiSettings(usable, usable && properties.chat().enabled(), usable, usable);
    }

    /**
     * 对话：回答关于系统中数据的问题（只能查询，不能修改）。对话不保存在服务器，前端每次带上之前的对话。
     * 回答中的姓名为代号，{@code names} 是代号与姓名的对应（只用于显示）。
     */
    @PostMapping("/api/ai/chat")
    @PreAuthorize("isAuthenticated()")
    @AuditLog("ai.chat")
    public ChatResponse chat(@Valid @RequestBody ChatRequest request, Authentication auth) {
        var model = access.require(auth);
        if (!properties.chat().enabled()) throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "error.aiUnavailable");
        return chat.chat(model, request, auth);
    }

    /**
     * 粘贴内容填表：从文字（和/或图片、PDF）中读取各项目的值。只返回读取结果，不保存任何数据；
     * 附件也不保存，只用于本次读取。
     */
    @PostMapping(value = "/api/ai/form-fill", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("isAuthenticated()")
    @AuditLog("ai.formFill")
    public FormFillResponse formFill(
            @Valid @RequestPart("request") FormFillRequest request,
            @RequestPart(value = "file", required = false) MultipartFile file,
            Authentication auth) {
        return formFill.fill(access.require(auth), request, file);
    }

    /**
     * 读取多行：从文字（和/或图片、PDF、Excel）中读取明细行（如作业报告书的每一天）。只返回读取结果，不保存任何数据；
     * 附件也不保存（需要保存时由业务画面另行上传）。
     */
    @PostMapping(value = "/api/ai/form-fill/rows", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("isAuthenticated()")
    @AuditLog("ai.formFill")
    public FormFillRowsResponse formFillRows(
            @Valid @RequestPart("request") FormFillRequest request,
            @RequestPart(value = "file", required = false) MultipartFile file,
            Authentication auth) {
        return formFill.fillRows(access.require(auth), request, file);
    }

    /**
     * 自然语言筛选：从一句话（如「停用的重点客户」）读取列表的筛选条件。只返回条件，不查询数据。
     * 与填表使用同一个模型（raku.ai.form-fill.model）。
     */
    @PostMapping("/api/ai/search")
    @PreAuthorize("isAuthenticated()")
    @AuditLog("ai.search")
    public FormFillResponse search(@Valid @RequestBody FormFillRequest request, Authentication auth) {
        return formFill.search(access.require(auth), request);
    }
}
