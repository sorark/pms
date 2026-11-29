package com.sorark.raku.system.user;

import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.system.RakuSystemProperties;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

/** 密码规则与加密。 */
@Component
public class PasswordPolicy {

    private final PasswordEncoder encoder;
    private final RakuSystemProperties properties;

    public PasswordPolicy(PasswordEncoder encoder, RakuSystemProperties properties) {
        this.encoder = encoder;
        this.properties = properties;
    }

    /** 校验强度后返回加密后的密码 */
    public String encode(String raw) {
        if (raw == null || raw.length() < properties.passwordMinLength()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "error.passwordTooShort", properties.passwordMinLength());
        }
        return encoder.encode(raw);
    }

    public boolean matches(String raw, String hash) {
        return raw != null && hash != null && encoder.matches(raw, hash);
    }
}
