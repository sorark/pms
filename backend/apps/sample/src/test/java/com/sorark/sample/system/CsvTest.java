package com.sorark.sample.system;

import static org.assertj.core.api.Assertions.assertThat;

import com.sorark.raku.core.csv.CsvReader;
import com.sorark.raku.core.csv.CsvWriter;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

/** 框架 raku-core 的 CSV 读写。 */
class CsvTest {

    @Test
    void writesBomQuotesAndFormulaGuard() {
        var out = new ByteArrayOutputStream();
        try (var csv = new CsvWriter(out)) {
            csv.row("名称", "说明");
            csv.row("A,B", "他说\"好\"");
            csv.row("=SUM(A1)", "-1.5");
            csv.row(null, "两\n行");
        }
        assertThat(out.toString(StandardCharsets.UTF_8))
                .isEqualTo("﻿名称,说明\r\n\"A,B\",\"他说\"\"好\"\"\"\r\n'=SUM(A1),-1.5\r\n,\"两\n行\"\r\n");
    }

    @Test
    void readsWhatItWrites() {
        var out = new ByteArrayOutputStream();
        try (var csv = new CsvWriter(out)) {
            csv.row("名称", "说明");
            csv.row("A,B", "他说\"好\"");
            csv.row("", "两\r\n行");
        }
        var rows = new ArrayList<List<String>>();
        var lines = new ArrayList<Integer>();
        try (var csv = new CsvReader(new ByteArrayInputStream(out.toByteArray()))) {
            List<String> row;
            while ((row = csv.next()) != null) {
                rows.add(row);
                lines.add(csv.lineNumber());
            }
        }
        assertThat(rows).containsExactly(List.of("名称", "说明"), List.of("A,B", "他说\"好\""), List.of("", "两\n行"));
        assertThat(lines).containsExactly(1, 2, 4); // 引号内换行计入行号
    }
}
