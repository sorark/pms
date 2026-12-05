package com.sorark.raku.ai;

import com.sorark.raku.ai.formfill.FormFillDtos.FormFillRequest;
import com.sorark.raku.ai.formfill.FormFillDtos.FormFillResponse;
import com.sorark.raku.ai.formfill.FormFillService;
import com.sorark.raku.system.audit.AuditLog;
import jakarta.validation.Valid;
import org.springframework.http.MediaType;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
public class AiController {

    private final AiAccess access;
    private final FormFillService formFill;

    public AiController(AiAccess access, FormFillService formFill) {
        this.access = access;
        this.formFill = formFill;
    }

    /** 当前用户能使用的 AI 功能（前端据此显示「AI 填入」等按钮） */
    public record AiSettings(boolean formFill) {}

    @GetMapping("/api/ai/settings")
    @PreAuthorize("isAuthenticated()")
    public AiSettings settings(Authentication auth) {
        return new AiSettings(access.usable(auth));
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
}
