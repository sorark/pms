package com.sorark.sample.customer;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.util.Currency;
import java.util.UUID;

/** 信用額度変更申請（承认机制的示例：两步承认）。 */
public final class CreditLimitDtos {

    private CreditLimitDtos() {}

    /**
     * 申请内容（以 JSON 保存在申请中）。
     *
     * @param creditLimit 变更后的信用额度；为空表示取消额度
     */
    public record CreditLimitChange(
            UUID customerId, @Schema(nullable = true) BigDecimal creditLimit, Currency currency, String reason) {}

    /** 申请时的当前值（承认画面中对比用） */
    public record CreditLimitSnapshot(
            String name, @Schema(nullable = true) BigDecimal creditLimit, Currency currency) {}

    /**
     * 提交申请。
     *
     * @param currency 省略时为默认币种
     */
    public record CreditLimitApplyRequest(
            @NotNull UUID customerId,

            @DecimalMin(value = "0", message = "{validation.amountMin}")
            @Digits(integer = 13, fraction = 2, message = "{validation.amount}")
            BigDecimal creditLimit,

            @Schema(nullable = true) Currency currency,
            @NotBlank @Size(max = 500) String reason) {}

    /**
     * 差し戻し后修改再申请。
     *
     * @param version 申请的版本（读取时的值）
     */
    public record CreditLimitResubmitRequest(
            @NotNull Long version,

            @DecimalMin(value = "0", message = "{validation.amountMin}")
            @Digits(integer = 13, fraction = 2, message = "{validation.amount}")
            BigDecimal creditLimit,

            @Schema(nullable = true) Currency currency,
            @NotBlank @Size(max = 500) String reason) {}
}
