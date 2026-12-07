package com.sorark.sample.customer;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * 客户的联系人（客户表单中的明细行）。请求、响应与数据库共用同一结构；校验规则与前端 customerFormSchema 的 contacts 一致。
 */
@Embeddable
public record CustomerContact(
        @Column(nullable = false, length = 50)
        @NotBlank(message = "{validation.required}")
        @Size(max = 50, message = "{validation.size}")
        String name,

        @Column(length = 50) @Schema(nullable = true) @Size(max = 50, message = "{validation.size}")
        String title,

        @Column(length = 30) @Schema(nullable = true) @Size(max = 30, message = "{validation.size}")
        String phone,

        @Column(length = 254)
        @Schema(nullable = true)
        @Email(message = "{validation.email}")
        @Size(max = 254, message = "{validation.size}")
        String email) {

    /** 去掉前后空白，空字符串存为 null */
    CustomerContact normalized() {
        return new CustomerContact(name.trim(), blankToNull(title), blankToNull(phone), blankToNull(email));
    }

    private static String blankToNull(String v) {
        return v == null || v.isBlank() ? null : v.trim();
    }
}
