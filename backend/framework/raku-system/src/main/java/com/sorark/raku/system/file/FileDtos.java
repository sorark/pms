package com.sorark.raku.system.file;

import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;
import java.util.UUID;

public final class FileDtos {

    private FileDtos() {}

    /** 文件信息。下载地址：GET /api/files/{id}/content（需登录） */
    public record FileResponse(
            UUID id,
            String name,
            String contentType,
            long size,
            @Schema(nullable = true) UUID uploadedBy,
            Instant createdAt) {

        public static FileResponse from(FileObject f) {
            return new FileResponse(
                    f.getId(),
                    f.getOriginalName(),
                    f.getContentType(),
                    f.getSize(),
                    f.getUploadedBy(),
                    f.getCreatedAt());
        }
    }
}
