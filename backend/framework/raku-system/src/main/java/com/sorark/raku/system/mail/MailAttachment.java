package com.sorark.raku.system.mail;

import java.util.UUID;

/**
 * 邮件附件：文件模块中的文件（先 {@code POST /api/files} 上传或由 {@code FileService.store} 保存）。
 * 任务参数中只保存文件 ID，发送时从 FileStorage 读取内容。
 *
 * @param fileId 文件 ID
 * @param filename 附件名；为空时用文件的原始文件名
 */
public record MailAttachment(UUID fileId, String filename) {

    public static MailAttachment of(UUID fileId) {
        return new MailAttachment(fileId, null);
    }
}
