package com.sorark.raku.system.file;

import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.system.RakuSystemProperties;
import com.sorark.raku.system.file.FileDtos.FileResponse;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.security.DigestInputStream;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Clock;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.MediaTypeFactory;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

@Service
@Transactional(readOnly = true)
public class FileService {

    private static final DateTimeFormatter MONTH =
            DateTimeFormatter.ofPattern("yyyy/MM").withZone(ZoneOffset.UTC);

    private final FileObjectRepository repository;
    private final FileStorage storage;
    private final FileAccessPolicy policy;
    private final RakuSystemProperties properties;
    private final Clock clock;

    public FileService(
            FileObjectRepository repository,
            FileStorage storage,
            FileAccessPolicy policy,
            RakuSystemProperties properties,
            Clock clock) {
        this.repository = repository;
        this.storage = storage;
        this.policy = policy;
        this.properties = properties;
        this.clock = clock;
    }

    @Transactional
    public FileResponse upload(MultipartFile file, Authentication auth) {
        if (file.isEmpty()) throw ApiException.badRequest("error.fileEmpty");
        var limit = properties.file().maxSize();
        if (file.getSize() > limit.toBytes()) {
            throw new ApiException(HttpStatus.CONTENT_TOO_LARGE, "error.fileTooLarge", limit.toMegabytes());
        }
        var name = sanitize(file.getOriginalFilename());
        var ext = extension(name);
        if (ext.isEmpty() || !properties.file().allowedExtensions().contains(ext)) {
            throw ApiException.badRequest("error.fileTypeNotAllowed");
        }
        try (var in = file.getInputStream()) {
            return save(name, ext, in, file.getSize(), FileAccessPolicy.userId(auth));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /**
     * 保存服务器端生成的文件（如异步任务的结果文件），不检查大小上限与扩展名白名单。
     *
     * @param owner 所有者（上传者），可为空
     */
    @Transactional
    public FileResponse store(String name, InputStream content, long size, UUID owner) {
        var safeName = sanitize(name);
        return save(safeName, extension(safeName), content, size, owner);
    }

    private FileResponse save(String name, String ext, InputStream content, long size, UUID owner) {
        // 类型按扩展名判断，不信任浏览器提供的 Content-Type
        var contentType = MediaTypeFactory.getMediaType(name)
                .orElse(MediaType.APPLICATION_OCTET_STREAM)
                .toString();
        var key = MONTH.format(clock.instant()) + "/" + UUID.randomUUID() + (ext.isEmpty() ? "" : "." + ext);
        String sha256;
        try (var in = new DigestInputStream(content, sha256Digest())) {
            storage.put(key, in, size, contentType);
            sha256 = HexFormat.of().formatHex(in.getMessageDigest().digest());
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        try {
            // 立即写入：同一事务中随后可能有 SQL 引用该文件（如任务的结果文件）
            var saved = repository.saveAndFlush(new FileObject(key, name, contentType, size, sha256, owner));
            return FileResponse.from(saved);
        } catch (RuntimeException e) {
            deleteQuietly(key);
            throw e;
        }
    }

    public FileResponse get(UUID id, Authentication auth) {
        return FileResponse.from(readable(id, auth));
    }

    /** 批量查询文件信息（业务数据展示附件列表时使用），无权读取的不返回 */
    public List<FileResponse> list(List<UUID> ids, Authentication auth) {
        return repository.findAllByIdIn(ids).stream()
                .filter(f -> policy.canRead(f, auth))
                .map(FileResponse::from)
                .toList();
    }

    public FileContent open(UUID id, Authentication auth) {
        var file = readable(id, auth);
        try {
            return new FileContent(file, storage.open(file.getStorageKey()));
        } catch (IOException e) {
            throw ApiException.notFound("error.fileNotFound");
        }
    }

    /**
     * 服务器端使用文件（不检查访问规则，由调用方决定可以使用哪些文件，如邮件附件）。不存在的 ID 不在结果中
     */
    public List<FileObject> findAll(java.util.Collection<UUID> ids) {
        return ids.isEmpty() ? List.of() : repository.findAllByIdIn(ids);
    }

    /** 服务器端读取文件内容（不检查访问规则）。调用方负责关闭流 */
    public InputStream openContent(FileObject file) throws IOException {
        return storage.open(file.getStorageKey());
    }

    @Transactional
    public void delete(UUID id, Authentication auth) {
        var file = find(id);
        if (!policy.canDelete(file, auth)) throw new ApiException(HttpStatus.FORBIDDEN, "error.forbidden");
        repository.delete(file);
        deleteQuietly(file.getStorageKey());
    }

    public record FileContent(FileObject file, InputStream stream) {}

    private FileObject readable(UUID id, Authentication auth) {
        var file = find(id);
        // 无权访问与不存在返回相同结果，避免探测
        if (!policy.canRead(file, auth)) throw ApiException.notFound("error.fileNotFound");
        return file;
    }

    private FileObject find(UUID id) {
        return repository.findById(id).orElseThrow(() -> ApiException.notFound("error.fileNotFound"));
    }

    private void deleteQuietly(String key) {
        try {
            storage.delete(key);
        } catch (IOException | RuntimeException ignored) {
            // 残留文件不影响业务，可由运维清理
        }
    }

    /** 去掉路径部分和控制字符，限制长度 */
    static String sanitize(String original) {
        var name = original == null ? "file" : original;
        name = name.substring(Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\')) + 1);
        name = name.replaceAll("[\\p{Cntrl}\"]", "").trim();
        if (name.isEmpty()) name = "file";
        return name.length() > 255 ? name.substring(name.length() - 255) : name;
    }

    static String extension(String name) {
        var dot = name.lastIndexOf('.');
        return dot < 0 ? "" : name.substring(dot + 1).toLowerCase(Locale.ROOT);
    }

    private static MessageDigest sha256Digest() {
        try {
            return MessageDigest.getInstance("SHA-256");
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
