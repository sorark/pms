package com.sorark.raku.system.file;

import com.sorark.raku.system.audit.AuditLog;
import com.sorark.raku.system.file.FileDtos.FileResponse;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;
import org.springframework.core.io.InputStreamResource;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/** 文件上传与下载（登录即可使用；规则见 {@link FileAccessPolicy}）。 */
@RestController
@RequestMapping("/api/files")
public class FileController {

    private final FileService service;

    public FileController(FileService service) {
        this.service = service;
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    @AuditLog(value = "file.upload", target = "file")
    public FileResponse upload(@RequestPart("file") MultipartFile file, Authentication auth) {
        return service.upload(file, auth);
    }

    /** 批量查询文件信息：/api/files?ids=a&ids=b */
    @GetMapping
    public List<FileResponse> list(@RequestParam List<UUID> ids, Authentication auth) {
        return service.list(ids, auth);
    }

    @GetMapping("/{id}")
    public FileResponse get(@PathVariable UUID id, Authentication auth) {
        return service.get(id, auth);
    }

    /** 下载（一律以附件形式返回，浏览器不会直接执行或渲染其中的内容） */
    @GetMapping("/{id}/content")
    public ResponseEntity<InputStreamResource> download(@PathVariable UUID id, Authentication auth) {
        var content = service.open(id, auth);
        var file = content.file();
        return ResponseEntity.ok()
                .header(
                        HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.attachment()
                                .filename(file.getOriginalName(), StandardCharsets.UTF_8)
                                .build()
                                .toString())
                .contentType(MediaType.parseMediaType(file.getContentType()))
                .contentLength(file.getSize())
                .body(new InputStreamResource(content.stream()));
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @AuditLog(value = "file.delete", target = "file")
    public void delete(@PathVariable UUID id, Authentication auth) {
        service.delete(id, auth);
    }
}
