package com.sorark.sample.ai;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

/** 测试用的最小 xlsx：一张工作表「11月」，含共享字符串（带读音）、日期・时刻・经过时间的样式 */
final class XlsxFixture {

    private XlsxFixture() {}

    static byte[] timesheet() {
        var parts = new LinkedHashMap<String, String>();
        parts.put(
                "[Content_Types].xml",
                "<Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\"/>");
        parts.put("xl/workbook.xml", """
                <workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" \
                xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
                <sheets><sheet name="11月" sheetId="1" r:id="rId1"/></sheets></workbook>""");
        parts.put("xl/_rels/workbook.xml.rels", """
                <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
                <Relationship Id="rId1" Type="worksheet" Target="worksheets/sheet1.xml"/></Relationships>""");
        // 0: 日付 1: 開始 2: 終了 3: 備考（ふりがな付き） 4: 定例会議
        parts.put("xl/sharedStrings.xml", """
                <sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
                <si><t>日付</t></si><si><t>開始</t></si><si><t>終了</t></si>
                <si><r><t>備考</t></r><rPh sb="0" eb="2"><t>ビコウ</t></rPh></si>
                <si><t>定例会議</t></si></sst>""");
        // 样式 0: 常规 1: 日期（内置 14） 2: 时刻（自定义 h:mm） 3: 经过时间（[h]:mm）
        parts.put("xl/styles.xml", """
                <styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
                <numFmts><numFmt numFmtId="164" formatCode="h:mm"/><numFmt numFmtId="165" formatCode="[h]:mm"/></numFmts>
                <cellXfs><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="164"/><xf numFmtId="165"/></cellXfs>
                </styleSheet>""");
        // 2026-11-02 = 46328，9:00 = 0.375，18:00 = 0.75，合计 8:00 = 0.3333..
        parts.put("xl/worksheets/sheet1.xml", """
                <worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>
                <row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c>\
                <c r="E1" t="s"><v>3</v></c></row>
                <row r="2"><c r="A2" s="1"><v>46328</v></c><c r="B2" s="2"><v>0.375</v></c>\
                <c r="C2" s="2"><v>0.75</v></c><c r="D2" s="3"><v>0.33333333333</v></c>\
                <c r="E2" t="s"><v>4</v></c></row>
                <row r="3"><c r="A3" s="1"><v>46329</v></c><c r="B3" t="inlineStr"><is><t>9:30</t></is></c></row>
                </sheetData></worksheet>""");
        return zip(parts);
    }

    static byte[] zip(Map<String, String> parts) {
        var out = new ByteArrayOutputStream();
        try (var zip = new ZipOutputStream(out)) {
            for (var e : parts.entrySet()) {
                zip.putNextEntry(new ZipEntry(e.getKey()));
                zip.write(e.getValue().getBytes(StandardCharsets.UTF_8));
                zip.closeEntry();
            }
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
        return out.toByteArray();
    }
}
