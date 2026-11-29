package com.sorark.raku.system.file;

import java.io.IOException;
import java.io.InputStream;

/**
 * 文件内容的存储。默认 {@link LocalFileStorage}（本地磁盘，开发与测试服务器）；
 * 上线 AWS 时声明一个基于 S3 的实现 Bean 即可替换，业务代码不变。
 */
public interface FileStorage {

    void put(String key, InputStream content, long size, String contentType) throws IOException;

    InputStream open(String key) throws IOException;

    void delete(String key) throws IOException;
}
