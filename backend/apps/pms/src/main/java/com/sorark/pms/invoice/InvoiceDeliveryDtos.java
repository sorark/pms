package com.sorark.pms.invoice;

import com.sorark.raku.system.job.JobStatus;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** 請求書の送付（メール送信・送付記録）の请求 / 响应，字段与前端 types/invoice-delivery.ts 对齐。 */
public final class InvoiceDeliveryDtos {

    private InvoiceDeliveryDtos() {}

    /** メール送信画面の初期値：宛先は先方担当者、CC は送信する本人、件名・本文は自社情報のテンプレートから */
    public record MailDraft(
            List<String> to,
            List<String> cc,
            String subject,
            String text,
            /** 添付する PDF のファイル名 */
            String attachmentName) {}

    /** 规则与前端 invoiceMailSchema 一致。PDF は必ず添付する */
    public record InvoiceMailRequest(
            @NotEmpty(message = "{validation.required}") @Size(max = 10, message = "{validation.size}")
            List<
                            @NotBlank(message = "{validation.required}") @Email(message = "{validation.email}")
                            @Size(max = 254, message = "{validation.size}") String>
                    to,

            @Schema(nullable = true) @Size(max = 10, message = "{validation.size}")
            List<
                            @NotBlank(message = "{validation.required}") @Email(message = "{validation.email}")
                            @Size(max = 254, message = "{validation.size}") String>
                    cc,

            @NotBlank(message = "{validation.required}") @Size(max = 200, message = "{validation.size}")
            String subject,

            @NotBlank(message = "{validation.required}") @Size(max = 4000, message = "{validation.size}")
            String text) {

        public InvoiceMailRequest normalized() {
            return new InvoiceMailRequest(
                    to.stream().map(String::trim).distinct().toList(),
                    cc == null
                            ? List.of()
                            : cc.stream().map(String::trim).distinct().toList(),
                    subject.trim(),
                    text.strip());
        }
    }

    /** 郵送・手渡しの記録。规则与前端 deliveryRecordSchema 一致 */
    public record DeliveryRecordRequest(
            @NotNull(message = "{validation.required}") DeliveryMethod method,
            @NotNull(message = "{validation.required}") LocalDate deliveredOn,

            @Schema(nullable = true) @Size(max = 500, message = "{validation.size}")
            String note) {}

    public record InvoiceDeliveryResponse(
            UUID id,
            DeliveryMethod method,
            LocalDate deliveredOn,
            List<String> to,
            List<String> cc,
            @Schema(nullable = true) String subject,
            @Schema(nullable = true) String note,
            /** メールの送信状況（後台任务）。手動記録は null */
            @Schema(nullable = true) JobStatus mailStatus,
            @Schema(nullable = true) String mailError,
            Instant createdAt,
            @Schema(nullable = true) String createdByName) {}
}
