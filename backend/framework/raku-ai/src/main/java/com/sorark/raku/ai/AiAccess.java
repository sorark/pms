package com.sorark.raku.ai;

import com.sorark.raku.core.error.ApiException;
import org.springframework.ai.chat.model.ChatModel;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;

/** AI 功能能否使用：已启用、有可用的模型、当前用户有权限。 */
public class AiAccess {

    private final RakuAiProperties properties;
    private final ObjectProvider<ChatModel> chatModel;

    public AiAccess(RakuAiProperties properties, ObjectProvider<ChatModel> chatModel) {
        this.properties = properties;
        this.chatModel = chatModel;
    }

    /** 系统层面是否可用（启用且有模型） */
    public boolean available() {
        return properties.enabled() && chatModel.getIfAvailable() != null;
    }

    public boolean permitted(Authentication auth) {
        var required = properties.permission();
        if (required.isBlank()) return true;
        return auth != null && auth.getAuthorities().stream().anyMatch(a -> required.equals(a.getAuthority()));
    }

    public boolean usable(Authentication auth) {
        return available() && permitted(auth);
    }

    /** 不能使用时抛出：未启用为 503，没有权限为 403 */
    public ChatModel require(Authentication auth) {
        if (!available()) throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "error.aiUnavailable");
        if (!permitted(auth)) throw new ApiException(HttpStatus.FORBIDDEN, "error.forbidden");
        return chatModel.getObject();
    }
}
