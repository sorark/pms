package com.sorark.raku.system.file;

import com.sorark.raku.system.audit.AuditIgnore;
import com.sorark.raku.system.audit.Audited;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/** 上传的文件。内容在 {@link FileStorage} 中，业务表只保存 id。 */
@Entity
@Audited("file")
@Table(schema = "sys", name = "file_object")
public class FileObject {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @AuditIgnore
    @Column(nullable = false, unique = true, length = 300, updatable = false)
    private String storageKey;

    @Column(nullable = false, length = 255)
    private String originalName;

    @Column(nullable = false, length = 100)
    private String contentType;

    @Column(nullable = false)
    private long size;

    @AuditIgnore
    @Column(nullable = false, length = 64)
    private String sha256;

    private UUID uploadedBy;

    @Column(nullable = false, updatable = false)
    private Instant createdAt;

    protected FileObject() {}

    public FileObject(
            String storageKey, String originalName, String contentType, long size, String sha256, UUID uploadedBy) {
        this.storageKey = storageKey;
        this.originalName = originalName;
        this.contentType = contentType;
        this.size = size;
        this.sha256 = sha256;
        this.uploadedBy = uploadedBy;
    }

    @PrePersist
    void prePersist() {
        if (createdAt == null) createdAt = Instant.now();
    }

    public UUID getId() {
        return id;
    }

    public String getStorageKey() {
        return storageKey;
    }

    public String getOriginalName() {
        return originalName;
    }

    public String getContentType() {
        return contentType;
    }

    public long getSize() {
        return size;
    }

    public String getSha256() {
        return sha256;
    }

    public UUID getUploadedBy() {
        return uploadedBy;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }
}
