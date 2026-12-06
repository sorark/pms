package com.sorark.raku.ai.action;

import com.sorark.raku.core.error.ApiException;
import jakarta.validation.Validator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.json.JsonMapper;

/** 用户确认后执行提案（POST /api/ai/actions/{name}）。 */
public class AiActionService {

    private static final Pattern NAME = Pattern.compile("[A-Za-z0-9_-]{1,64}");

    private final Map<String, AiAction<?>> actions = new LinkedHashMap<>();
    private final JsonMapper jsonMapper;
    private final Validator validator;

    public AiActionService(List<AiAction<?>> actions, JsonMapper jsonMapper, Validator validator) {
        for (var a : actions) {
            if (!NAME.matcher(a.name()).matches())
                throw new IllegalStateException("Invalid AI action name: " + a.name());
            if (this.actions.putIfAbsent(a.name(), a) != null)
                throw new IllegalStateException("Duplicate AI action: " + a.name());
        }
        this.jsonMapper = jsonMapper;
        this.validator = validator;
    }

    public List<AiAction<?>> actions() {
        return List.copyOf(actions.values());
    }

    public static boolean permitted(String required, Authentication auth) {
        if (required == null || required.isBlank()) return true;
        return auth != null
                && auth.getAuthorities().stream()
                        .anyMatch(a -> required.equals(a.getAuthority()) || "*".equals(a.getAuthority()));
    }

    public String execute(String name, Map<String, Object> params, Authentication auth) {
        var action = actions.get(name);
        if (action == null) throw ApiException.notFound("error.notFound");
        if (!permitted(action.permission(), auth)) throw new ApiException(HttpStatus.FORBIDDEN, "error.forbidden");
        return run(action, params);
    }

    private <P> String run(AiAction<P> action, Map<String, Object> params) {
        P p;
        try {
            p = jsonMapper.convertValue(params, action.paramsType());
        } catch (JacksonException | IllegalArgumentException e) {
            throw ApiException.badRequest("error.badRequest");
        }
        if (p == null || !validator.validate(p).isEmpty()) throw ApiException.badRequest("error.badRequest");
        return action.execute(p);
    }
}
