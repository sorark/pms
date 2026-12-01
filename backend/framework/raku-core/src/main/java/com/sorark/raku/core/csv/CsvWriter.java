package com.sorark.raku.core.csv;

import java.io.BufferedWriter;
import java.io.IOException;
import java.io.OutputStream;
import java.io.OutputStreamWriter;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.List;

/**
 * CSV 输出（RFC 4180）：UTF-8 带 BOM（Excel 直接打开不乱码），换行 CRLF，必要时加引号。
 * 以 = + - @ 开头的值前加单引号，防止 Excel 当作公式执行（CSV 注入）。
 */
public class CsvWriter implements AutoCloseable {

    private final BufferedWriter out;

    public CsvWriter(OutputStream out) {
        this.out = new BufferedWriter(new OutputStreamWriter(out, StandardCharsets.UTF_8));
        write("﻿");
    }

    public CsvWriter row(Object... values) {
        return row(Arrays.asList(values));
    }

    public CsvWriter row(List<?> values) {
        var line = new StringBuilder();
        for (int i = 0; i < values.size(); i++) {
            if (i > 0) line.append(',');
            line.append(escape(values.get(i)));
        }
        write(line.append("\r\n").toString());
        return this;
    }

    static String escape(Object value) {
        if (value == null) return "";
        var s = value.toString();
        if (!s.isEmpty() && "=+-@\t\r".indexOf(s.charAt(0)) >= 0 && !isNumber(s)) s = "'" + s;
        if (s.contains(",") || s.contains("\"") || s.contains("\n") || s.contains("\r")) {
            return "\"" + s.replace("\"", "\"\"") + "\"";
        }
        return s;
    }

    /** 负数不是公式 */
    private static boolean isNumber(String s) {
        return s.matches("-?\\d+(\\.\\d+)?");
    }

    private void write(String s) {
        try {
            out.write(s);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /** 写出缓冲内容（不关闭底层流） */
    @Override
    public void close() {
        try {
            out.flush();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
