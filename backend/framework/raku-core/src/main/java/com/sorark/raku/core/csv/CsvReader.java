package com.sorark.raku.core.csv;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

/**
 * CSV 读取（RFC 4180）：UTF-8（忽略 BOM），支持引号内的逗号、换行与 "" 转义，CRLF / LF 均可。
 * 空行跳过。
 */
public class CsvReader implements AutoCloseable {

    private final BufferedReader in;
    private boolean first = true;
    private int lineNumber;

    public CsvReader(InputStream in) {
        this.in = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8));
    }

    /** 已读取的物理行数（引号内换行也计入），用于错误信息中的行号 */
    public int lineNumber() {
        return lineNumber;
    }

    /** 下一行的各列，没有更多行时返回 null */
    public List<String> next() {
        try {
            String line;
            do {
                line = in.readLine();
                if (line == null) return null;
                lineNumber++;
                if (first) {
                    first = false;
                    if (line.startsWith("﻿")) line = line.substring(1);
                }
            } while (line.isEmpty());
            return parse(line);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private List<String> parse(String line) throws IOException {
        var fields = new ArrayList<String>();
        var field = new StringBuilder();
        var quoted = false;
        var i = 0;
        while (true) {
            if (i >= line.length()) {
                if (!quoted) break;
                // 引号内换行：接着读下一行
                var nextLine = in.readLine();
                if (nextLine == null) break;
                lineNumber++;
                field.append('\n');
                line = nextLine;
                i = 0;
                continue;
            }
            var c = line.charAt(i++);
            if (quoted) {
                if (c == '"') {
                    if (i < line.length() && line.charAt(i) == '"') {
                        field.append('"');
                        i++;
                    } else {
                        quoted = false;
                    }
                } else {
                    field.append(c);
                }
            } else if (c == '"') {
                quoted = true;
            } else if (c == ',') {
                fields.add(field.toString());
                field.setLength(0);
            } else {
                field.append(c);
            }
        }
        fields.add(field.toString());
        return fields;
    }

    @Override
    public void close() {
        try {
            in.close();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
