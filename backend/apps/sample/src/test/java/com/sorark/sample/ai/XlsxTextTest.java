package com.sorark.sample.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.sorark.raku.ai.formfill.XlsxText;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** Excel 转文字（raku-ai 的 XlsxText） */
class XlsxTextTest {

    @Test
    void convertsCellsByDisplayFormat() {
        var bytes = XlsxFixture.timesheet();
        assertThat(XlsxText.isXlsx(bytes)).isTrue();
        // 日期・时刻・经过时间按样式转换，读音不输出，空单元格保留位置
        assertThat(XlsxText.toText(bytes)).isEqualTo("""
                        ## 11月
                        日付\t開始\t終了\t\t備考
                        2026-11-02\t09:00\t18:00\t8:00\t定例会議
                        2026-11-03\t9:30
                        """);
    }

    @Test
    void rejectsOtherZipFiles() {
        var zip = XlsxFixture.zip(Map.of("word/document.xml", "<document/>"));
        assertThat(XlsxText.isXlsx(zip)).isFalse();
        assertThat(XlsxText.isXlsx("plain text".getBytes())).isFalse();
        assertThatThrownBy(() -> XlsxText.toText(zip)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void ignoresExternalEntities() {
        var bytes = XlsxFixture.zip(Map.of("xl/workbook.xml", """
                <?xml version="1.0"?><!DOCTYPE x [<!ENTITY e SYSTEM "file:///etc/passwd">]>
                <workbook><sheets><sheet name="&e;" r:id="rId1"/></sheets></workbook>"""));
        assertThatThrownBy(() -> XlsxText.toText(bytes)).isInstanceOf(IllegalArgumentException.class);
    }
}
