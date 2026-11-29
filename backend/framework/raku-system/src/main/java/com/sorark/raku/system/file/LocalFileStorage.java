package com.sorark.raku.system.file;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;

/** 把文件保存在本地目录（raku.system.file.local-dir）。 */
public class LocalFileStorage implements FileStorage {

    private final Path base;

    public LocalFileStorage(Path base) {
        this.base = base.toAbsolutePath().normalize();
    }

    @Override
    public void put(String key, InputStream content, long size, String contentType) throws IOException {
        var target = resolve(key);
        Files.createDirectories(target.getParent());
        Files.copy(content, target, StandardCopyOption.REPLACE_EXISTING);
    }

    @Override
    public InputStream open(String key) throws IOException {
        return Files.newInputStream(resolve(key));
    }

    @Override
    public void delete(String key) throws IOException {
        Files.deleteIfExists(resolve(key));
    }

    /** 防止 ../ 等越出存储目录 */
    private Path resolve(String key) {
        var path = base.resolve(key).normalize();
        if (!path.startsWith(base)) throw new IllegalArgumentException("Invalid storage key");
        return path;
    }
}
